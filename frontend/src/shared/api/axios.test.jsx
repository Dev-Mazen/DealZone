import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest'
import axios from 'axios'
import api, { tokenStore, buildApiError, API_BASE_URL } from './axios'
import { catalogService } from './services/catalogService'
import { authService } from './services/authService'
import { notificationService } from './services/notificationService'

const originalAdapter = api.defaults.adapter
const response = (config, data = { ok: true }) => ({ config, data, status: 200, statusText: 'OK', headers: {} })
function rejected(config, status, data = { status, title: 'Denied' }) {
  return new axios.AxiosError('Request rejected', 'ERR_BAD_RESPONSE', config, null,
    { config, status, data, statusText: 'Denied', headers: {} })
}
function deferred() {
  let resolve, reject
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}
beforeEach(() => {
  tokenStore.clearAll()
  localStorage.clear()
  tokenStore.setAccess('old-access')
  tokenStore.setRefresh('old-refresh')
})
afterEach(() => {
  api.defaults.adapter = originalAdapter
  vi.restoreAllMocks()
  tokenStore.clearAll()
  localStorage.clear()
})

describe('real Axios transport contract', () => {
  it.each([['en', 'en-US'], ['ar', 'ar-EG']])('attaches auth and language headers for %s', async (language, header) => {
    localStorage.setItem('dz_lang', language)
    api.defaults.adapter = vi.fn(async config => {
      expect(config.headers.get('Authorization')).toBe('Bearer old-access')
      expect(config.headers.get('Accept-Language')).toBe(header)
      expect(config.timeout).toBe(30000)
      expect(config.baseURL).toBe(API_BASE_URL)
      return response(config)
    })
    await api.get('/catalog/products')
    expect(api.defaults.adapter).toHaveBeenCalledTimes(1)
  })

  it('replays concurrent reads and a purchase with one refresh and unchanged request data', async () => {
    const gate = deferred(), seen = []
    const refresh = vi.spyOn(axios, 'post').mockReturnValue(gate.promise)
    const payload = { catalogProductId: 'product-1', quantity: 2, clientRequestId: 'fixed-id' }
    api.defaults.adapter = vi.fn(async config => {
      seen.push({ url: config.url, data: config.data, auth: config.headers.get('Authorization') })
      if (config.headers.get('Authorization') === 'Bearer old-access') throw rejected(config, 401)
      return response(config)
    })
    const done = Promise.all([api.get('/deals/mine'), catalogService.directPurchaseProduct(payload)])
    await vi.waitFor(() => expect(api.defaults.adapter).toHaveBeenCalledTimes(2))
    await new Promise(resolve => setTimeout(resolve, 0))
    gate.resolve({ data: { accessToken: 'new-access', refreshToken: 'new-refresh' } })
    await done
    expect(refresh).toHaveBeenCalledExactlyOnceWith(`${API_BASE_URL}/auth/refresh`, { refreshToken: 'old-refresh' })
    expect(tokenStore.getAccess()).toBe('new-access')
    expect(tokenStore.getRefresh()).toBe('new-refresh')
    const purchases = seen.filter(x => x.url === '/purchases/direct')
    expect(purchases).toHaveLength(2)
    expect(purchases[0].data).toBe(purchases[1].data)
    expect(JSON.parse(purchases[1].data)).toEqual(payload)
    expect(seen.filter(x => x.auth === 'Bearer new-access')).toHaveLength(2)
  })

  it('normalizes refresh failure for both the initiating and queued requests', async () => {
    const gate = deferred(), expired = vi.fn()
    window.addEventListener('auth:session-expired', expired)
    vi.spyOn(axios, 'post').mockReturnValue(gate.promise)
    api.defaults.adapter = vi.fn(async config => { throw rejected(config, 401) })
    const done = Promise.allSettled([api.get('/deals/mine'), api.get('/notifications')])
    try {
      await vi.waitFor(() => expect(api.defaults.adapter).toHaveBeenCalledTimes(2))
      await new Promise(resolve => setTimeout(resolve, 0))
      const problem = { status: 401, title: 'Session expired', detail: 'Sign in again' }
      gate.reject(rejected({ url: '/auth/refresh' }, 401, problem))
      const results = await done
      for (const result of results) {
        expect(result.status).toBe('rejected')
        expect(result.reason).toMatchObject({ status: 401, message: 'Sign in again', problem })
      }
      expect(tokenStore.getAccess()).toBeNull()
      expect(tokenStore.getRefresh()).toBeNull()
      expect(expired).toHaveBeenCalledTimes(1)
    } finally { window.removeEventListener('auth:session-expired', expired) }
  })

  it('does not refresh again when a queued request still returns 401 after replay', async () => {
    const gate = deferred()
    const refresh = vi.spyOn(axios, 'post').mockReturnValueOnce(gate.promise)
      .mockResolvedValue({ data: { accessToken: 'another-access', refreshToken: 'another-refresh' } })
    api.defaults.adapter = vi.fn(async config => { throw rejected(config, 401) })
    const done = Promise.allSettled([api.get('/deals/mine'), api.get('/notifications')])
    await vi.waitFor(() => expect(api.defaults.adapter).toHaveBeenCalledTimes(2))
    await new Promise(resolve => setTimeout(resolve, 0))
    gate.resolve({ data: { accessToken: 'new-access', refreshToken: 'new-refresh' } })
    const results = await done
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(api.defaults.adapter).toHaveBeenCalledTimes(4)
    expect(results.every(x => x.status === 'rejected' && x.reason.status === 401)).toBe(true)
  })

  it('clears credentials and emits expiry when no refresh token is present', async () => {
    tokenStore.setRefresh(null)
    const refresh = vi.spyOn(axios, 'post').mockRejectedValue(new Error('Unexpected refresh HTTP call')), expired = vi.fn()
    window.addEventListener('auth:session-expired', expired)
    api.defaults.adapter = async config => { throw rejected(config, 401) }
    try {
      await expect(api.get('/deals/mine')).rejects.toMatchObject({ status: 401 })
      expect(refresh).not.toHaveBeenCalled()
      expect(expired).toHaveBeenCalledTimes(1)
      expect(tokenStore.getAccess()).toBeNull()
    } finally { window.removeEventListener('auth:session-expired', expired) }
  })

  it.each(['/auth/login', '/auth/register', '/auth/refresh', '/auth/confirm-email-code', '/auth/reset-password'])('never auto-refreshes rejected auth endpoint %s', async url => {
    const refresh = vi.spyOn(axios, 'post').mockRejectedValue(new Error('Unexpected refresh HTTP call'))
    api.defaults.adapter = vi.fn(async config => { throw rejected(config, 401) })
    await expect(api.post(url, {})).rejects.toMatchObject({ status: 401 })
    expect(refresh).not.toHaveBeenCalled()
    expect(api.defaults.adapter).toHaveBeenCalledTimes(1)
  })

  it.each([400, 403, 409, 503])('does not retry or refresh an ordinary mutation failure %s', async status => {
    const refresh = vi.spyOn(axios, 'post').mockRejectedValue(new Error('Unexpected refresh HTTP call'))
    api.defaults.adapter = vi.fn(async config => { throw rejected(config, status) })
    await expect(catalogService.directPurchaseProduct({ clientRequestId: 'same-id' })).rejects.toMatchObject({ status })
    expect(api.defaults.adapter).toHaveBeenCalledTimes(1)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('archives a supplier product with DELETE /catalog/products/:id', async () => {
    const seen = []
    api.defaults.adapter = vi.fn(async config => {
      seen.push({ method: config.method, url: config.url })
      return { config, data: '', status: 204, statusText: 'No Content', headers: {} }
    })
    await catalogService.deleteProduct('product-1')
    expect(seen).toEqual([{ method: 'delete', url: '/catalog/products/product-1' }])
  })

  it('keeps validation fields and combines their messages', () => {
    const errors = { quantity: ['Must be positive'], address: ['Required'] }
    const error = buildApiError({ response: { status: 400, data: { status: 400, errors } } })
    expect(error).toMatchObject({ status: 400, validationErrors: errors, message: 'Must be positive Required' })
  })

  it('maps network failure to status zero', async () => {
    api.defaults.adapter = async config => { throw new axios.AxiosError('Network Error', 'ERR_NETWORK', config) }
    await expect(api.get('/catalog/products')).rejects.toMatchObject({ status: 0, message: 'Network Error' })
  })

  it('preserves cancellation for a notification query and never treats it as session expiry', async () => {
    const controller = new AbortController()
    const dispatched = deferred()
    const refresh = vi.spyOn(axios, 'post').mockRejectedValue(new Error('Unexpected refresh'))
    const expired = vi.fn()
    window.addEventListener('auth:session-expired', expired)
    api.defaults.adapter = vi.fn(config => new Promise((_resolve, reject) => {
      expect(config.signal).toBe(controller.signal)
      expect(config.url).toBe('/notifications')
      expect(config.params).toEqual({ pageSize: 50 })
      dispatched.resolve()
      config.signal.addEventListener('abort', () => reject(new axios.CanceledError('canceled', config)), { once: true })
    }))
    try {
      const request = notificationService.getAll({ pageSize: 50 }, { signal: controller.signal })
      await dispatched.promise
      controller.abort()
      await expect(request).rejects.toBeInstanceOf(axios.CanceledError)
      expect(refresh).not.toHaveBeenCalled()
      expect(expired).not.toHaveBeenCalled()
      expect(api.defaults.adapter).toHaveBeenCalledTimes(1)
    } finally { window.removeEventListener('auth:session-expired', expired) }
  })

  it('serializes profile avatar multipart fields through the real service', async () => {
    const file = new File(['fixture'], 'avatar.png', { type: 'image/png' })
    api.defaults.adapter = async config => {
      expect(config.url).toBe('/auth/profile/avatar')
      expect(config.method).toBe('put')
      expect(config.data).toBeInstanceOf(FormData)
      expect([...config.data.keys()]).toEqual(['fullName', 'phoneNumber', 'removeAvatar', 'avatar'])
      expect(config.data.get('removeAvatar')).toBe('false')
      expect(config.data.get('avatar').name).toBe('avatar.png')
      return response(config, { fullName: 'Fixture' })
    }
    expect(await authService.updateProfileAvatar({ fullName: 'Fixture', phoneNumber: '01000000000' }, file, false)).toEqual({ fullName: 'Fixture' })
  })
})

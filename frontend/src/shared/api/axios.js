import { getInitialLanguage } from '../../utils/language'
import { getTranslation, hasTranslation } from '../../hooks/useTranslation'
import axios from 'axios'

/** Fired when the server refuses an action because the caller's company is not verified yet. */
export const VERIFICATION_REQUIRED_EVENT = 'dz:verification-required'
export const COMPANY_NOT_APPROVED_CODE = 'company.notApproved'

// ============================================================
// Configuration
// ============================================================

export const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL ||
  (import.meta.env?.PROD ? '/api/v1' : 'http://localhost:5023/api/v1')

// ============================================================
// Token storage (in-memory + localStorage for persistence)
// ============================================================

let accessToken = null

export const tokenStore = {
  getAccess: () => accessToken || localStorage.getItem('dz_access'),
  setAccess: (t) => {
    accessToken = t
    if (t) localStorage.setItem('dz_access', t)
    else localStorage.removeItem('dz_access')
  },
  getRefresh: () => localStorage.getItem('dz_refresh'),
  setRefresh: (t) => {
    if (t) localStorage.setItem('dz_refresh', t)
    else localStorage.removeItem('dz_refresh')
  },
  clearAll: () => {
    accessToken = null
    localStorage.removeItem('dz_access')
    localStorage.removeItem('dz_refresh')
  },
}

// ============================================================
// Axios instance
// ============================================================

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  timeout: 30_000,
})

// ============================================================
// Request interceptor — attach access token + language header
// ============================================================

api.interceptors.request.use(
  (config) => {
    const token = tokenStore.getAccess()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    const lang = getInitialLanguage()
    config.headers['Accept-Language'] = lang === 'ar' ? 'ar-EG' : 'en-US'
    return config
  },
  (err) => Promise.reject(err),
)

// ============================================================
// Refresh token queue — prevents concurrent 401 spamming
// ============================================================

let isRefreshing = false
let failedQueue = []

const processQueue = (error, token) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) reject(buildApiError(error))
    else resolve(token)
  })
  failedQueue = []
}

// ============================================================
// Response interceptor — 401 refresh, error normalization
// ============================================================

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (axios.isCancel(error)) {
      return Promise.reject(error)
    }

    const original = error.config

    const isAuthEndpoint =
      original?.url?.includes('/auth/login') ||
      original?.url?.includes('/auth/register') ||
      original?.url?.includes('/auth/refresh') ||
      original?.url?.includes('/auth/confirm-email') ||
      original?.url?.includes('/auth/resend-confirmation') ||
      original?.url?.includes('/auth/forgot-password') ||
      original?.url?.includes('/auth/reset-password')

    // ── 401 handling with token refresh ──
    if (
      error.response?.status === 401 &&
      !original._retry &&
      !isAuthEndpoint
    ) {
      original._retry = true
      if (isRefreshing) {
        // Queue the request until refresh resolves
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        }).then((newToken) => {
          original.headers.Authorization = `Bearer ${newToken}`
          return api(original)
        })
      }

      isRefreshing = true

      const refreshToken = tokenStore.getRefresh()
      if (!refreshToken) {
        // No refresh token — clear state and reject
        tokenStore.clearAll()
        processQueue(error, null)
        isRefreshing = false
        window.dispatchEvent(new CustomEvent('auth:session-expired'))
        return Promise.reject(buildApiError(error))
      }

      try {
        const { data } = await axios.post(`${API_BASE_URL}/auth/refresh`, {
          refreshToken,
        })
        tokenStore.setAccess(data.accessToken)
        tokenStore.setRefresh(data.refreshToken)
        processQueue(null, data.accessToken)
        original.headers.Authorization = `Bearer ${data.accessToken}`
        isRefreshing = false
        return api(original)
      } catch (refreshErr) {
        tokenStore.clearAll()
        processQueue(refreshErr, null)
        isRefreshing = false
        window.dispatchEvent(new CustomEvent('auth:session-expired'))
        return Promise.reject(buildApiError(refreshErr))
      }
    }

    const apiError = buildApiError(error)
    // Browse mode: a rejected commercial action opens the "complete verification" prompt.
    if (apiError.status === 403 && apiError.code === COMPANY_NOT_APPROVED_CODE) {
      apiError.verificationRequired = true
      window.dispatchEvent(new CustomEvent(VERIFICATION_REQUIRED_EVENT))
    }
    return Promise.reject(apiError)
  },
)

// ============================================================
// Error normalizer
// ============================================================

function currentLanguage() {
  return getInitialLanguage()
}

/** Returns the translated message for `code` / `errorCodes`, or null when none is known. */
export function translateErrorCodes(problem, lang = currentLanguage()) {
  if (!problem) return null
  const codes = []
  if (problem.errorCodes && typeof problem.errorCodes === 'object') codes.push(...Object.values(problem.errorCodes).flat())
  if (problem.code) codes.push(problem.code)
  const texts = [...new Set(codes.filter(Boolean))].filter(hasTranslation).map((c) => getTranslation(c, lang))
  return texts.length ? texts.join(' ') : null
}

/** General translated text for common statuses, used only when the server sent no known error code. */
const STATUS_FALLBACK_KEYS = {
  403: 'error.http.forbidden',
  404: 'error.http.notFound',
  409: 'error.http.conflict',
  429: 'error.http.tooManyRequests',
}

export function fallbackForStatus(status, lang = currentLanguage()) {
  const key = STATUS_FALLBACK_KEYS[status] || (status >= 500 ? 'error.http.server' : null)
  return key && hasTranslation(key) ? getTranslation(key, lang) : null
}

export function buildApiError(error) {
  const problem = (error.response?.data) || {
    status: error.response?.status ?? 0,
    title: error.message || 'Network Error',
  }

  let message = problem.detail || problem.title || error.message || 'An error occurred'
  if (problem.errors && typeof problem.errors === 'object') {
    const errorMessages = Object.values(problem.errors).flat().filter(Boolean)
    if (errorMessages.length > 0) {
      message = errorMessages.join(' ')
    }
  }
  // Prefer the translated text for API error codes (the code is the i18n key), in the UI language.
  const translated = translateErrorCodes(problem)
  const status = problem.status || error.response?.status || 0
  if (translated) message = translated
  else if (!(problem.errors && Object.keys(problem.errors).length) && !(currentLanguage() === 'en' && problem.detail)) {
    // No known code and no field messages: show a translated general text. The server text is English only,
    // so it stays for English readers when it carries a specific detail.
    message = fallbackForStatus(status) || message
  }

  const apiError = new Error(message)
  apiError.status = problem.status || error.response?.status || 0
  apiError.problem = problem
  apiError.validationErrors = problem.errors || null
  apiError.code = problem.code || null
  apiError.errorCodes = problem.errorCodes || null

  return apiError
}

export default api


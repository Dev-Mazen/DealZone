import api, { API_BASE_URL } from '../axios'

/**
 * Optional photos: RFQ (buyer, suppliers who can see the RFQ, admin), quote (supplier, the RFQ's buyer, admin)
 * and public company / product photos. The private ones are read through the API with the user's token
 * (see AuthImage); the public ones have plain URLs.
 */
const upload = (url, file, extra = {}, onProgress) => {
  const form = new FormData()
  Object.entries(extra).forEach(([k, v]) => form.append(k, v))
  form.append('file', file, file.name)
  return api
    .post(url, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e) => onProgress?.(e.total ? Math.round((e.loaded * 100) / e.total) : 0),
      timeout: 120_000,
    })
    .then((r) => r.data)
}

/** Public photo path of the API (no token needed), used by marketplace, company profile and product images. */
export const publicPhotoUrl = (idOrPath) => {
  const origin = API_BASE_URL.replace(/\/api\/v1\/?$/, '')
  if (typeof idOrPath === 'string' && idOrPath.startsWith('/api/')) return `${origin}${idOrPath}`
  return `${API_BASE_URL}/company-photos/${idOrPath}`
}

/** `CatalogProduct.ImageUrlsJson` is a JSON array of public photo paths; anything unreadable is "no images". */
export const parseProductImages = (json) => {
  if (!json) return []
  try {
    const list = JSON.parse(json)
    return Array.isArray(list) ? list.filter((p) => typeof p === 'string').map(publicPhotoUrl) : []
  } catch {
    return []
  }
}

export const photoService = {
  listRfq: (rfqId) => api.get(`/rfqs/${rfqId}/photos`).then((r) => r.data),
  uploadRfq: (rfqId, file, onProgress) => upload(`/rfqs/${rfqId}/photos`, file, {}, onProgress),
  deleteRfq: (rfqId, photoId) => api.delete(`/rfqs/${rfqId}/photos/${photoId}`),
  rfqBlob: (rfqId, photoId) => api.get(`/rfqs/${rfqId}/photos/${photoId}`, { responseType: 'blob' }).then((r) => r.data),

  listOffer: (offerId) => api.get(`/offers/${offerId}/photos`).then((r) => r.data),
  uploadOffer: (offerId, file, onProgress) => upload(`/offers/${offerId}/photos`, file, {}, onProgress),
  deleteOffer: (offerId, photoId) => api.delete(`/offers/${offerId}/photos/${photoId}`),
  offerBlob: (offerId, photoId) => api.get(`/offers/${offerId}/photos/${photoId}`, { responseType: 'blob' }).then((r) => r.data),

  listCompany: (companyId) => api.get(`/companies/${companyId}/photos`).then((r) => r.data),
  /** kind: 'Logo' | 'Workshop' | 'Product' */
  uploadMine: (kind, file, onProgress) => upload('/companies/me/photos', file, { kind }, onProgress),
  deleteMine: (photoId) => api.delete(`/companies/me/photos/${photoId}`),
}

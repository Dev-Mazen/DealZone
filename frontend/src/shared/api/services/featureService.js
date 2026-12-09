import api from '../axios'

export const featureService = {
  // Public: effective feature flags, e.g. { productCatalog: true, directPurchase: true, ... }
  getFlags: () => api.get('/features').then((r) => r.data),

  // Public: non-secret settings for UI estimates, e.g. { vatRate: 0.14 } (P2 L-08)
  getPublicSettings: () => api.get('/settings/public').then((r) => r.data),

  // Public: supplier industry sectors for the directory filter (configured on the backend)
  getIndustrySectors: () => api.get('/companies/industry-sectors').then((r) => r.data),
}

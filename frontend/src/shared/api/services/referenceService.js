import api from '../axios'

export const referenceService = {
  // Public: active governorates from the Governorates table, e.g. [{ code, nameAr, nameEn, countryCode, isActive, sortOrder }]
  getGovernorates: (country) => api.get('/governorates', { params: country ? { country } : undefined }).then((r) => r.data),
}

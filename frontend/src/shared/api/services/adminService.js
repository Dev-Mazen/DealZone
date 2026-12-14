import api from '../axios'

export const adminService = {
  // Verification
  getPendingCompanies: () =>
    api.get('/admin/verification/pending').then((r) => r.data),

  getCompanyVerificationDetail: (companyId) =>
    api.get(`/admin/verification/${companyId}`).then((r) => r.data),

  approveCompany: (companyId) =>
    api.post(`/admin/verification/${companyId}/approve`).then((r) => r.data),

  rejectCompany: (companyId, reason, track) =>
    api.post(`/admin/verification/${companyId}/reject`, { reason, track: track || null }).then((r) => r.data),

  requestCompanyChanges: (companyId, reason, track) =>
    api.post(`/admin/verification/${companyId}/request-changes`, { reason, track: track || null }).then((r) => r.data),

  getDocumentDownloadUrl: (companyId, documentId) =>
    `/admin/verification/${companyId}/documents/${documentId}/download`,

  downloadDocument: (companyId, documentId) =>
    api
      .get(`/admin/verification/${companyId}/documents/${documentId}/download`, {
        responseType: 'blob',
      })
      .then((r) => r.data),

  // Field visit (level 2 verification, item 14)
  getFieldVisit: (companyId) =>
    api.get(`/admin/verification/${companyId}/field-visit`).then((r) => r.data || null),

  recordFieldVisitCheck: (companyId, check) =>
    api.post(`/admin/verification/${companyId}/field-visit/checks`, check).then((r) => r.data),

  uploadFieldVisitPhoto: (companyId, file) => {
    const form = new FormData()
    form.append('file', file)
    return api
      .post(`/admin/verification/${companyId}/field-visit/photo`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
      .then((r) => r.data)
  },

  getFieldVisitPhoto: (companyId) =>
    api.get(`/admin/verification/${companyId}/field-visit/photo`, { responseType: 'blob' }).then((r) => r.data),

  completeFieldVisit: (companyId) =>
    api.post(`/admin/verification/${companyId}/field-visit/complete`).then((r) => r.data),

  // Analytics & Reporting
  getAnalytics: (params) =>
    api.get('/admin/analytics', { params }).then((r) => r.data),
  // RFQs per governorate and quoted share: params { fromDate, toDate, sector }
  getGovernorateStats: (params) =>
    api.get('/admin/analytics/governorates', { params }).then((r) => r.data),

  // Sector gate: list sectors with demand, open or close one
  // includeArchived: the tree view can show archived sectors too (history)
  getSectors: (includeArchived = false) => api.get('/admin/sectors', { params: includeArchived ? { includeArchived: true } : undefined }).then((r) => r.data),
  // Read-only spec templates of every sector (closed ones included); editing them is deferred (P-05)
  getSpecTemplates: () => api.get('/admin/sectors/spec-templates').then((r) => r.data),
  getClosedSectorDemand: (params) => api.get('/admin/sectors/demand', { params }).then((r) => r.data),
  getSectorOpenPreview: (id) => api.get(`/admin/sectors/${id}/open-preview`).then((r) => r.data),
  // CSV of the waiting companies that agreed to be contacted (never the others); returned as a Blob
  getWaitingCompaniesCsv: (id) => api.get(`/admin/sectors/${id}/waiting-companies.csv`, { responseType: 'blob' }).then((r) => r.data),
  setSectorOpen: (id, isOpen) => api.put(`/admin/sectors/${id}/open`, { isOpen }).then((r) => r.data),

  // Commission settings (rate, min, max, free deals) with audit
  getCommission: () => api.get('/admin/commission').then((r) => r.data),
  updateCommission: (body) => api.put('/admin/commission', body).then((r) => r.data),
  getCommissionAudit: (take) => api.get('/admin/commission/audit', { params: { take } }).then((r) => r.data),

  exportCompaniesCsv: () =>
    api.get('/admin/analytics/export/companies', { responseType: 'blob' }).then((r) => r.data),

  // Deal log CSV: same filters as the on-screen log (sectorCode, governorateCode, status, fromUtc, toUtc)
  exportDealsCsv: (params) =>
    api.get('/admin/analytics/export/deals', { params, responseType: 'blob' }).then((r) => r.data),

  // Admin operations: counters, RFQs with no quote, deal log
  getReportCounters: () => api.get('/admin/reports/counters').then((r) => r.data),
  getNoQuoteRfqs: (params) => api.get('/admin/reports/no-quote-rfqs', { params }).then((r) => r.data),
  getDealLog: (params) => api.get('/admin/reports/deals', { params }).then((r) => r.data),

  // Shipping providers
  createShippingProvider: (data) =>
    api.post('/admin/shipping-providers', data).then((r) => r.data),

  getShippingProviders: (params) =>
    api.get('/admin/shipping-providers', { params }).then((r) => r.data),

  getShippingProvider: (id) =>
    api.get(`/admin/shipping-providers/${id}`).then((r) => r.data),

  updateShippingProvider: (id, data) =>
    api.put(`/admin/shipping-providers/${id}`, data).then((r) => r.data),

  activateShippingProvider: (id) =>
    api.post(`/admin/shipping-providers/${id}/activate`).then((r) => r.data),

  deactivateShippingProvider: (id) =>
    api.post(`/admin/shipping-providers/${id}/deactivate`).then((r) => r.data),

  deleteShippingProvider: (id) =>
    api.delete(`/admin/shipping-providers/${id}`).then((r) => r.data),

  // Admin shipments
  getAllShipments: (params) =>
    api.get('/admin/shipments', { params }).then((r) => r.data),

  // Admin catalog products (all products, no active/verified filter)
  getAdminProducts: (params) =>
    api.get('/admin/catalog/products', { params }).then((r) => r.data),
}

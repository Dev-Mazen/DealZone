import api from '../axios'

export const catalogService = {
  getCategories: () =>
    api.get('/catalog/categories').then((r) => r.data),

  /** Spec templates of open sectors (closed sectors have none). */
  getSectorTemplates: () =>
    api.get('/catalog/sector-templates').then((r) => r.data),

  getCategory: (id) =>
    api.get(`/catalog/categories/${id}`).then((r) => r.data),

  getMaterials: (params) =>
    api.get('/catalog/materials', { params }).then((r) => r.data),

  getMaterial: (id) =>
    api.get(`/catalog/materials/${id}`).then((r) => r.data),

  getUnits: () =>
    api.get('/catalog/units').then((r) => r.data),

  getUnit: (id) =>
    api.get(`/catalog/units/${id}`).then((r) => r.data),

  // Direct Catalog Purchase Contract
  getProducts: (params) =>
    api.get('/catalog/products', { params }).then((r) => r.data),

  // Supplier management: all own products (including inactive/archived)
  getMyProducts: (params) =>
    api.get('/catalog/products/mine', { params }).then((r) => r.data),

  getProduct: (id) =>
    api.get(`/catalog/products/${id}`).then((r) => r.data),

  createProduct: (data) =>
    api.post('/catalog/products', data).then((r) => r.data),

  updateProduct: (id, data) =>
    api.put(`/catalog/products/${id}`, data).then((r) => r.data),

  // Archives (soft-deletes) a supplier's own product: DELETE → 204, sets IsActive=false/IsArchived=true
  deleteProduct: (id) =>
    api.delete(`/catalog/products/${id}`).then((r) => r.data),

  directPurchaseProduct: (payload) =>
    api.post(`/purchases/direct`, payload).then((r) => r.data),

  // Item 12: the supplier confirms the direct order (unitPrice = new price, or omit to confirm as listed)
  respondToOrder: (dealId, { unitPrice, note } = {}) =>
    api.post(`/purchases/orders/${dealId}/respond`, { unitPrice: unitPrice ?? null, note: note || null }).then((r) => r.data),

  acceptOrderPrice: (dealId) =>
    api.post(`/purchases/orders/${dealId}/accept-price`).then((r) => r.data),

  declineOrder: (dealId, reason) =>
    api.post(`/purchases/orders/${dealId}/decline`, { reason }).then((r) => r.data),

  // Admin catalog
  // The whole tree for the admin: archived and inactive nodes included
  getAdminCategories: () =>
    api.get('/admin/catalog/categories').then((r) => r.data),

  renameCategory: (id, data) =>
    api.put(`/admin/catalog/categories/${id}/rename`, data).then((r) => r.data),

  archiveCategory: (id) =>
    api.post(`/admin/catalog/categories/${id}/archive`).then((r) => r.data),

  unarchiveCategory: (id) =>
    api.post(`/admin/catalog/categories/${id}/unarchive`).then((r) => r.data),

  createCategory: (data) =>
    api.post('/admin/catalog/categories', data).then((r) => r.data),

  updateCategory: (id, data) =>
    api.put(`/admin/catalog/categories/${id}`, data).then((r) => r.data),

  deleteCategory: (id) =>
    api.delete(`/admin/catalog/categories/${id}`).then((r) => r.data),

  createMaterial: (data) =>
    api.post('/admin/catalog/materials', data).then((r) => r.data),

  updateMaterial: (id, data) =>
    api.put(`/admin/catalog/materials/${id}`, data).then((r) => r.data),

  deleteMaterial: (id) =>
    api.delete(`/admin/catalog/materials/${id}`).then((r) => r.data),

  createUnit: (data) =>
    api.post('/admin/catalog/units', data).then((r) => r.data),

  updateUnit: (id, data) =>
    api.put(`/admin/catalog/units/${id}`, data).then((r) => r.data),

  deleteUnit: (id) =>
    api.delete(`/admin/catalog/units/${id}`).then((r) => r.data),
}


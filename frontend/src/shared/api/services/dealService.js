import api from '../axios'

export const dealService = {
  getMine: (params) =>
    api.get('/deals/mine', { params }).then((r) => r.data),

  get: (id) =>
    api.get(`/deals/${id}`).then((r) => r.data),

  confirm: (id) =>
    api.post(`/deals/${id}/confirm`).then((r) => r.data),

  // Buyer: goods received and match the spec (DepositPaid -> Delivered)
  markDelivered: (id) =>
    api.post(`/deals/${id}/delivered`).then((r) => r.data),

  // Admin: move an order along the transition table (e.g. Legacy orders)
  adminChangeStatus: (id, status, note) =>
    api.post(`/deals/${id}/admin-status`, { status, note }).then((r) => r.data),

  // Payments (information only; DealZone never holds money)
  getPayments: (id) =>
    api.get(`/deals/${id}/payments`).then((r) => r.data),

  uploadReceipt: (id, { kind, amount, method, transactionReference, file }) => {
    const form = new FormData()
    form.append('kind', kind)
    form.append('amount', String(amount))
    form.append('method', method)
    if (transactionReference) form.append('transactionReference', transactionReference)
    form.append('file', file)
    return api.post(`/deals/${id}/receipts`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data)
  },

  // Disputes (item 20): the other party's reply and evidence from both sides
  getDispute: (id, disputeId) =>
    api.get(`/deals/${id}/disputes/${disputeId}`).then((r) => r.data),

  respondToDispute: (id, disputeId, note) =>
    api.post(`/deals/${id}/disputes/${disputeId}/respond`, { note }).then((r) => r.data),

  addDisputeEvidence: (id, disputeId, { note, file }) => {
    const form = new FormData()
    if (note) form.append('note', note)
    form.append('file', file)
    return api.post(`/deals/${id}/disputes/${disputeId}/evidence`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data)
  },

  downloadDisputeEvidence: (id, disputeId, evidenceId) =>
    api.get(`/deals/${id}/disputes/${disputeId}/evidence/${evidenceId}/file`, { responseType: 'blob' }).then((r) => r.data),

  // Shipment tracking (item 16): one timeline, whatever the source
  getTracking: (id) =>
    api.get(`/deals/${id}/tracking`).then((r) => r.data),

  openShipment: (id) =>
    api.post(`/deals/${id}/tracking`, {}).then((r) => r.data),

  updateShipment: (shipmentId, { status, note, eta, driverName, driverPhone, vehiclePlate, liveLocationUrl, photo }) => {
    const form = new FormData()
    form.append('status', status)
    if (note) form.append('note', note)
    if (eta) form.append('eta', eta)
    if (driverName) form.append('driverName', driverName)
    if (driverPhone) form.append('driverPhone', driverPhone)
    if (vehiclePlate) form.append('vehiclePlate', vehiclePlate)
    if (liveLocationUrl) form.append('liveLocationUrl', liveLocationUrl)
    if (photo) form.append('photo', photo)
    return api.post(`/shipments/${shipmentId}/tracking-events`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data)
  },

  downloadShipmentPhoto: (shipmentId, eventId) =>
    api.get(`/shipments/${shipmentId}/tracking-events/${eventId}/photo`, { responseType: 'blob' }).then((r) => r.data),

  confirmReceipt: (id, receiptId) =>
    api.post(`/deals/${id}/receipts/${receiptId}/confirm`).then((r) => r.data),

  markReceiptNotReceived: (id, receiptId, reason) =>
    api.post(`/deals/${id}/receipts/${receiptId}/not-received`, { reason }).then((r) => r.data),

  downloadReceipt: (id, receiptId) =>
    api.get(`/deals/${id}/receipts/${receiptId}/file`, { responseType: 'blob' }).then((r) => r.data),

  // Numbered purchase order (DZ-xxxx) and its PDF
  getPurchaseOrder: (id) =>
    api.get(`/deals/${id}/purchase-order`).then((r) => r.data),

  downloadPurchaseOrderPdf: (id, lang) =>
    api.get(`/deals/${id}/purchase-order/pdf`, { params: { lang }, responseType: 'blob' }).then((r) => r.data),

  complete: (id) =>
    api.post(`/deals/${id}/complete`).then((r) => r.data),

  cancel: (id, reason) =>
    api.post(`/deals/${id}/cancel`, { reason }).then((r) => r.data),

  openDispute: (id, category, description) =>
    api.post(`/deals/${id}/disputes`, { category, description }).then((r) => r.data),

  getDisputes: (id) =>
    api.get(`/deals/${id}/disputes`).then((r) => r.data),

  // Shipments (Read-only for deal participants)
  getDealShipments: (dealId) =>
    api.get(`/deals/${dealId}/shipments`).then((r) => r.data),

  // Reviews
  submitReview: (dealId, rating, comment) =>
    api.post(`/deals/${dealId}/reviews`, { rating, comment }).then((r) => r.data),

  getDealReviews: (dealId) =>
    api.get(`/deals/${dealId}/reviews`).then((r) => r.data),
}

export const shipmentService = {
  getMine: (params) =>
    api.get('/shipments/mine', { params }).then((r) => r.data),

  get: (id) =>
    api.get(`/shipments/${id}`).then((r) => r.data),

  updateTracking: (id, data) =>
    api.put(`/shipments/${id}/tracking`, data).then((r) => r.data),

  updateStatus: (id, status, location, description) =>
    api.post(`/shipments/${id}/status`, { status, location, description }).then((r) => r.data),
}

export const adminDisputeService = {
  getAll: (params) =>
    api.get('/admin/disputes', { params }).then((r) => r.data),

  get: (id) =>
    api.get(`/admin/disputes/${id}`).then((r) => r.data),

  // Enums travel as numbers. action: 1 = continue, 2 = cancel, 3 = return to targetStatus (30 Confirmed, 40 DepositPaid,
  // 50 Delivered, 60 Completed); favor: 0 = neither, 1 = the company that opened it, 2 = the other party.
  resolve: (id, action, resolutionNotes, { targetStatus, favor } = {}) =>
    api.post(`/admin/disputes/${id}/resolve`, {
      action,
      resolutionNotes,
      targetStatus: action === 3 ? targetStatus : undefined,
      favor: favor ?? 0,
    }).then((r) => r.data),
}


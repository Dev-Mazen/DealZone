import api from '../axios'

export const notificationService = {
  getAll: (params, config) =>
    api.get('/notifications', { ...config, params }).then((r) => r.data),

  getUnreadCount: (config) =>
    api.get('/notifications/unread-count', config).then((r) => r.data),

  markAsRead: (id) =>
    api.post(`/notifications/${id}/read`).then((r) => r.data),

  markAllAsRead: () =>
    api.post('/notifications/read-all').then((r) => r.data),
}


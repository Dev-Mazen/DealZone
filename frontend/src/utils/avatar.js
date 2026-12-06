export function avatarInitials(name) {
  return (name?.trim().match(/\S+/gu) ?? []).slice(0, 2)
    .map((word) => [...word][0]).join('').toLocaleUpperCase()
}

export function resolveAvatarUrl(src, base) {
  if (typeof src !== 'string') return null
  if (src.startsWith('blob:')) return src
  if (!/^\/api\/v1\/avatars\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(src)) return null
  return base.replace(/\/+$/, '') + src.slice('/api/v1'.length)
}

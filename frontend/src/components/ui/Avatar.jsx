import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { API_BASE_URL } from '../../shared/api/axios'
import { avatarInitials, resolveAvatarUrl } from '../../utils/avatar'
import { useAuthStore } from '../../store/authStore'

const sizes = {
  xs: 'size-6 text-[10px]',
  sm: 'size-8 text-xs',
  md: 'size-12 text-base',
  lg: 'size-16 text-xl',
}

function AvatarImage({ src }) {
  const [status, setStatus] = useState('loading')
  return status === 'failed' ? null : (
    <img src={src} alt="" decoding="async" referrerPolicy="no-referrer"
      onLoad={() => setStatus('loaded')} onError={() => setStatus('failed')}
      className={`absolute inset-0 size-full object-cover ${status === 'loaded' ? '' : 'opacity-0'}`} />
  )
}

export default function Avatar({ src, name, userId, size = 'md', className = '' }) {
  const ownProfile = useAuthStore((s) => userId && s.user?.id === userId ? s.user : null)
  const url = resolveAvatarUrl(ownProfile ? ownProfile.avatarUrl : src, API_BASE_URL)
  const initials = avatarInitials(ownProfile?.fullName ?? name)
  return (
    <span aria-hidden="true" className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#06245B] font-bold text-white ${sizes[size] ?? sizes.md} ${className}`}>
      {initials || <UserRound className="size-1/2" />}
      {url && <AvatarImage key={url} src={url} />}
    </span>
  )
}

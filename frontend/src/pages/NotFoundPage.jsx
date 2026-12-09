import { Link } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import { useTranslation } from '../hooks/useTranslation'
import { useAuthStore } from '../store/authStore'
import Button from '../components/ui/Button'
import Logo from '../components/common/Logo'
import RouteMeta from '../components/common/RouteMeta'

/** P2 T-10 / L-06: a wrong link shows a clear page instead of silently sending the user home. */
export default function NotFoundPage() {
  const { t } = useTranslation()
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col items-center justify-center px-4 text-center">
      <RouteMeta titleKey="title.notFound" />
      <div className="mb-8"><Logo /></div>
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-8 max-w-md w-full">
        <div className="w-14 h-14 rounded-2xl bg-[#EAF4FF] text-[#1266D6] flex items-center justify-center mx-auto mb-4">
          <SearchX size={28} aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-[#06245B] mb-2">{t('title.notFound')}</h1>
        <p className="text-sm text-[#64748B] mb-6">{t('notFound.body')}</p>
        <Button as={Link} to={isAuthenticated ? '/dashboard' : '/'} variant="primary">
          {isAuthenticated ? t('notFound.toDashboard') : t('notFound.toHome')}
        </Button>
      </div>
    </div>
  )
}

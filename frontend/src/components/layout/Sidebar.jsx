import { useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, LogOut } from 'lucide-react'
import { useUIStore } from '../../store/uiStore'
import { useAuthStore } from '../../store/authStore'
import Avatar from '../ui/Avatar'
import { useTranslation } from '../../hooks/useTranslation'
import { usePermissions } from '../../hooks/usePermissions'
import { getNavSections, getRoleKey, getRoleLabel, getActiveItemKey } from './navConfig'
import { notificationService } from '../../shared/api/services/notificationService'
import { authService } from '../../shared/api/services/authService'
import { tokenStore } from '../../shared/api/axios'
import { useFeatureFlags } from '../../hooks/useFeatureFlags'

export default function Sidebar({ mobileOpen = false, onMobileClose = () => { } }) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const user = useAuthStore((s) => s.user)
  const clearAuth = useAuthStore((s) => s.clearAuth)

  const handleLogout = async () => {
    try {
      const rt = tokenStore.getRefresh()
      if (rt) await authService.logout(rt)
    } catch {
      // ignore network error on logout
    } finally {
      onMobileClose()
      qc.clear()
      clearAuth()
      navigate('/')
    }
  }

  const collapsed = useUIStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useUIStore((s) => s.toggleSidebar)

  const { isSystemAdmin, isSupplierOnly, isBuyerOnly, isVerified } = usePermissions()
  const roleKey = getRoleKey({ isSystemAdmin, isSupplierOnly, isBuyerOnly })
  const { flags: featureFlags } = useFeatureFlags()
  const sections = useMemo(() => getNavSections(roleKey, isAr, featureFlags), [roleKey, isAr, featureFlags])

  // Same query key as the Navbar bell, so the count is shared and no extra request is made.
  const { data: unreadData } = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: ({ signal }) => notificationService.getUnreadCount({ signal }),
    enabled: Boolean(user),
    refetchInterval: 30_000,
    staleTime: 20_000,
  })
  const unreadCount = unreadData?.unreadCount ?? 0
  const activeKey = getActiveItemKey(pathname, sections)

  // قفل على الموبايل عند تغيير الصفحة
  useEffect(() => {
    onMobileClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  const CollapseIcon = collapsed
    ? isAr ? ChevronLeft : ChevronRight
    : isAr ? ChevronRight : ChevronLeft

  return (
    <>
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 top-16 bg-[rgba(6,36,91,0.4)] z-[1020]"
          onClick={onMobileClose}
          aria-hidden="true"
        />
      )}

      <aside
        id="app-sidebar"
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? 'true' : undefined}
        aria-label={t('sidebar.mainNavigation')}
        className={[
          'fixed start-0 top-16 bottom-0 z-[1025] w-64 bg-white border-e border-[rgba(6,36,91,0.06)]',
          'transition-all duration-300',
          collapsed ? 'md:w-20' : 'md:w-64',
          mobileOpen ? 'translate-x-0 shadow-xl' : 'hidden -translate-x-full rtl:translate-x-full',
          'md:block md:translate-x-0 md:rtl:translate-x-0 md:shadow-none',
        ].join(' ')}
      >
        <nav className="flex flex-col h-full p-3">
          <div className="flex-1 overflow-y-auto space-y-4">
            {/* الدور وحالة التوثيق */}
            {!isSystemAdmin && (
              <div className={`px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl ${collapsed ? 'md:hidden' : ''}`}>
                <p className="text-[11px] font-bold text-[#06245B] truncate">
                  {getRoleLabel(roleKey, isAr)}
                </p>
                {isVerified ? (
                  <span className="mt-1 inline-block text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                    ✓ {t('sidebar.verified')}
                  </span>
                ) : (
                  <Link
                    to="/onboarding/verification"
                    className="mt-1 inline-block text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 px-1.5 py-0.5 rounded"
                  >
                    {t('sidebar.unverifiedCompleteVerification')}
                  </Link>
                )}
              </div>
            )}

            {sections.map((section, idx) => (
              <div key={section.key}>
                {section.title && (
                  <>
                    <p
                      className={`px-3 mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400 ${collapsed ? 'md:hidden' : ''
                        }`}
                    >
                      {section.title}
                    </p>
                    {idx > 0 && (
                      <hr className={`hidden mb-2 border-slate-100 ${collapsed ? 'md:block' : ''}`} />
                    )}
                  </>
                )}
                <ul className="space-y-1">
                  {section.items.map((item) => {
                    const Icon = item.icon
                    const active = item.key === activeKey
                    const badge = item.key === 'notifications' ? unreadCount : 0
                    return (
                      <li key={item.key}>
                        <Link
                          to={item.path}
                          title={collapsed ? item.label : undefined}
                          aria-label={collapsed ? item.label : undefined}
                          aria-current={active ? 'page' : undefined}
                          className={[
                            'group relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors duration-150',
                            collapsed ? 'md:justify-center' : '',
                            active
                              ? 'bg-[#EAF4FF] text-[#06245B] font-semibold'
                              : 'text-[#64748B] hover:bg-[#F4F7FB] hover:text-[#06245B]',
                          ].join(' ')}
                        >
                          {active && (
                            <span aria-hidden="true" className="absolute start-0 top-2 bottom-2 w-1 rounded-e-full bg-[#1266D6]" />
                          )}
                          <span className="relative shrink-0">
                            <Icon
                              size={20}
                              className={active ? 'text-[#1266D6]' : 'group-hover:text-[#1266D6]'}
                            />
                            {badge > 0 && (
                              <span
                                title={t('sidebar.unreadCount', { count: badge })}
                                className={`absolute -top-1.5 -end-1.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold leading-4 text-center hidden ${collapsed ? 'md:block' : ''}`}
                              >
                                {badge > 9 ? '9+' : badge}
                              </span>
                            )}
                          </span>
                          <span className={`truncate flex-1 text-sm ${collapsed ? 'md:hidden' : ''}`}>
                            {item.label}
                          </span>
                          {badge > 0 && (
                            <span
                              title={t('sidebar.unreadCount', { count: badge })}
                              className={`min-w-[20px] h-5 px-1.5 rounded-full bg-red-500 text-white text-[11px] font-bold leading-5 text-center ${collapsed ? 'md:hidden' : ''}`}
                            >
                              {badge > 9 ? '9+' : badge}
                            </span>
                          )}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-100 space-y-1.5">
            {user && <Link to="/profile" title={user.fullName}
              className={`flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-[#EAF4FF] ${collapsed ? 'md:justify-center' : ''}`}>
              <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
              <span className={`truncate text-sm font-semibold text-[#06245B] ${collapsed ? 'md:sr-only' : ''}`}>{user.fullName}</span>
            </Link>}
            {user && (
              <button
                type="button"
                onClick={handleLogout}
                title={collapsed ? t('nav.logout') : undefined}
                aria-label={t('nav.logout')}
                className={`flex items-center gap-3 w-full px-3 py-2 rounded-xl text-sm font-semibold text-[#EF4444] hover:bg-red-50 transition-colors ${collapsed ? 'md:justify-center' : ''}`}
              >
                <LogOut size={18} className="shrink-0" />
                <span className={collapsed ? 'md:hidden' : ''}>{t('nav.logout')}</span>
              </button>
            )}
            <button
              onClick={toggleSidebar}
              className="hidden md:flex items-center justify-center w-full h-10 rounded-xl border border-[rgba(6,36,91,0.1)] hover:bg-[#EAF4FF] text-[#64748B] hover:text-[#06245B] transition-colors"
              aria-label={
                collapsed
                  ? t('sidebar.expandSidebar')
                  : t('sidebar.collapseSidebar')
              }
            >
              <CollapseIcon size={18} />
            </button>
          </div>
        </nav>
      </aside>
    </>
  )
}

import { Link, NavLink, Outlet, Navigate } from 'react-router-dom'
import Avatar from '../../components/ui/Avatar'
import { useAuthStore } from '../../store/authStore'
import { ShieldCheck, Building2, Package, Handshake, Truck, BarChart3, MapPin, Layers, Percent, ClipboardList } from 'lucide-react'
import { usePermissions } from '../../hooks/usePermissions'
import { useTranslation } from '../../hooks/useTranslation'
import { useFeatureFlags, FEATURES } from '../../hooks/useFeatureFlags'

export default function AdminLayout() {
  const { isSystemAdmin } = usePermissions()
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const user = useAuthStore((s) => s.user)
  const { isEnabled } = useFeatureFlags()

  if (!isSystemAdmin) {
    return <Navigate to="/dashboard" replace />
  }

  const adminNav = [
    { path: '/admin/analytics', label: isAr ? 'المؤشرات والتحليلات' : 'Analytics & KPIs', icon: BarChart3 },
    { path: '/admin/governorates', label: t('admin.governorates'), icon: MapPin },
    { path: '/admin/sectors', label: t('admin.sectors.nav'), icon: Layers },
    { path: '/admin/operations', label: t('admin.ops.nav'), icon: ClipboardList },
    { path: '/admin/commission', label: t('admin.commission.nav'), icon: Percent },
    { path: '/admin/verification', label: isAr ? 'طلبات توثيق الشركات' : 'Verification Queue', icon: Building2 },
    { path: '/admin/catalog', label: isAr ? 'إدارة الكتالوج الصناعي' : 'Catalog Management', icon: Package },
    { path: '/admin/disputes', label: isAr ? 'فض النزاعات والوساطة' : 'Disputes Mediation', icon: Handshake },
    // A-07: the old shipping-partners page is behind a flag that is OFF, so it is not in the menu.
    ...(isEnabled(FEATURES.ADMIN_SHIPPING_PARTNERS)
      ? [{ path: '/admin/shipping', label: isAr ? 'مزودو خدمات الشحن' : 'Shipping Partners', icon: Truck }]
      : []),
  ]

  return (
    <div className="space-y-6">
      {/* Admin header */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#06245B] flex items-center justify-center">
          <ShieldCheck size={20} className="text-[#00D9F5]" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-[#06245B]">
            {isAr ? 'لوحة إدارة المنصة والتحليلات' : 'Admin Control Portal & Analytics'}
          </h1>
          <p className="text-xs text-[#64748B]">
            {isAr ? 'الإشراف على العمليات وتوثيق الشركات وتقارير الصفقات' : 'System administration, corporate verification & transaction intelligence'}
          </p>
        </div>
        {user && <Link to="/profile" className="ms-auto flex max-w-full items-center gap-2 text-sm font-semibold text-[#06245B]">
          <Avatar src={user.avatarUrl} name={user.fullName} size="sm" />
          <span className="truncate">{user.fullName}</span>
        </Link>}
      </div>

      {/* Admin nav tabs */}
      <div className="flex gap-2 flex-wrap border-b border-[rgba(6,36,91,0.08)] pb-0">
        {adminNav.map(({ path, label, icon: Icon }) => (
          <NavLink
            key={path}
            to={path}
            className={({ isActive }) => [
              'flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-all -mb-px',
              isActive
                ? 'border-[#00D9F5] text-[#06245B] bg-[#EAF4FF]/40 rounded-t-lg'
                : 'border-transparent text-[#64748B] hover:text-[#06245B] hover:border-[#CBD5E1]',
            ].join(' ')}
          >
            <Icon size={16} />
            {label}
          </NavLink>
        ))}
      </div>

      {/* Page content */}
      <Outlet />
    </div>
  )
}

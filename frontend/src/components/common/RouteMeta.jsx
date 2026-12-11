import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useTranslation } from '../../hooks/useTranslation'

/**
 * P2 T-10: the tab title and meta description follow the page and the language.
 * Longest matching path prefix wins; unknown paths fall back to the home title.
 */
export const ROUTE_TITLES = [
  ['/admin', 'title.admin'],
  ['/about', 'title.about'],
  ['/privacy', 'title.privacy'],
  ['/terms', 'title.terms'],
  ['/marketplace', 'title.marketplace'],
  ['/suppliers', 'title.suppliers'],
  ['/buyers', 'title.company'],
  ['/companies', 'title.company'],
  ['/login', 'title.login'],
  ['/register', 'title.register'],
  ['/forgot-password', 'title.forgotPassword'],
  ['/reset-password', 'title.resetPassword'],
  ['/confirm-email', 'title.confirmEmail'],
  ['/dashboard', 'title.dashboard'],
  ['/rfqs/create', 'title.rfqCreate'],
  ['/rfqs', 'title.rfqs'],
  ['/offers', 'title.offers'],
  ['/deals', 'title.deals'],
  ['/shipments', 'title.shipments'],
  ['/notifications', 'title.notifications'],
  ['/profile', 'title.profile'],
  ['/company', 'title.companySettings'],
  ['/negotiations', 'title.negotiations'],
  ['/catalog/my-products', 'title.myProducts'],
  ['/onboarding/company', 'title.onboarding'],
  ['/onboarding/verification', 'title.verification'],
]

export function titleKeyFor(pathname) {
  const match = ROUTE_TITLES
    .filter(([prefix]) => pathname === prefix || pathname.startsWith(prefix + '/'))
    .sort((a, b) => b[0].length - a[0].length)[0]
  return match ? match[1] : 'title.home'
}

export default function RouteMeta({ titleKey }) {
  const { pathname } = useLocation()
  const { t } = useTranslation()
  const key = titleKey || titleKeyFor(pathname)
  useEffect(() => {
    document.title = key === 'title.home' ? `DealZone — ${t(key)}` : `${t(key)} | DealZone`
    const meta = document.querySelector('meta[name="description"]')
    if (meta) meta.setAttribute('content', t('meta.description'))
  }, [key, t])
  return null
}

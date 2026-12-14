import { useEffect, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { VerificationPromptProvider } from './components/verification/VerificationPrompt'
import { useAuthStore } from './store/authStore'
import { authService } from './shared/api/services/authService'
import { tokenStore } from './shared/api/axios'
import { FullPageSpinner } from './components/ui/Spinner'
import ToastContainer from './components/ui/Toast'
import AppLayout, { PublicLayout } from './components/layout/AppLayout'
import ErrorBoundary from './components/common/ErrorBoundary'
import ScrollToTop from './components/common/ScrollToTop'
import RouteMeta from './components/common/RouteMeta'
import PlatformBootstrap from './components/common/PlatformBootstrap'
import FeatureRoute from './components/common/FeatureRoute'
import DemoAutofill from './components/common/DemoAutofill'
import { FEATURES } from './hooks/useFeatureFlags'

// Lazy-loaded pages
const LandingPage = lazy(() => import('./pages/public/LandingPage'))
const SectorPage = lazy(() => import('./pages/public/SectorPage'))
const AboutPage = lazy(() => import('./pages/public/AboutPage'))
const LegalPage = lazy(() => import('./pages/public/LegalPage'))
const LoginPage = lazy(() => import('./pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage'))
const ConfirmEmailPage = lazy(() => import('./pages/auth/ConfirmEmailPage'))
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'))
const DashboardPage = lazy(() => import('./pages/dashboard/DashboardPage'))
const MarketplacePage = lazy(() => import('./pages/marketplace/MarketplacePage'))
const ProductDetailPage = lazy(() => import('./pages/marketplace/ProductDetailPage'))
const SupplierProductsPage = lazy(() => import('./pages/catalog/SupplierProductsPage'))
const NegotiationsPage = lazy(() => import('./pages/negotiations/NegotiationsPage'))
const NegotiationDetailPage = lazy(() => import('./pages/negotiations/NegotiationDetailPage'))
const CompanyOnboardingPage = lazy(() => import('./pages/company/CompanyOnboardingPage'))
const VerificationPage = lazy(() => import('./pages/company/VerificationPage'))
const RfqsPage = lazy(() => import('./pages/RfqsPage'))
const CreateRfqPage = lazy(() => import('./pages/CreateRfqPage'))
const RfqDetailPage = lazy(() => import('./pages/RfqDetailPage'))
const MyOffersPage = lazy(() => import('./pages/offers/MyOffersPage'))
const OfferRevisionsPage = lazy(() => import('./pages/offers/OfferRevisionsPage'))
const SubmitOfferPage = lazy(() => import('./pages/offers/SubmitOfferPage'))
const ReviseOfferPage = lazy(() => import('./pages/offers/ReviseOfferPage'))
const DealsListPage = lazy(() => import('./pages/deals/DealsListPage'))
const DealDetailPage = lazy(() => import('./pages/deals/DealDetailPage'))
const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'))
const ProfilePage = lazy(() => import('./pages/settings/ProfilePage'))
const CompanySettingsPage = lazy(() => import('./pages/settings/CompanySettingsPage'))
const ShipmentDetailPage = lazy(() => import('./pages/shipments/ShipmentDetailPage'))
const ShipmentsListPage = lazy(() => import('./pages/shipments/ShipmentsListPage'))
const SupplierDirectoryPage = lazy(() => import('./pages/suppliers/SupplierDirectoryPage'))
const CompanyProfilePage = lazy(() => import('./pages/suppliers/CompanyProfilePage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))

// Admin pages
const AdminAnalyticsPage = lazy(() => import('./pages/admin/AdminAnalyticsPage'))
const AdminGovernoratesPage = lazy(() => import('./pages/admin/AdminGovernoratesPage'))
const AdminOperationsPage = lazy(() => import('./pages/admin/AdminOperationsPage'))
const AdminCommissionPage = lazy(() => import('./pages/admin/AdminCommissionPage'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout'))
const AdminVerificationPage = lazy(() => import('./pages/admin/AdminVerificationPage'))
const AdminVerificationDetailPage = lazy(() => import('./pages/admin/AdminVerificationDetailPage'))
const AdminCatalogPage = lazy(() => import('./pages/admin/AdminCatalogPage'))
const AdminDisputesPage = lazy(() => import('./pages/admin/AdminDisputesPage'))
const AdminShippingPage = lazy(() => import('./pages/admin/AdminShippingPage'))

const shouldRetry = (count, err) => {
  const s = err?.status ?? err?.response?.status
  if (s && s < 500) return false
  return count < 2
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: shouldRetry,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
})

function App() {
  const setUser = useAuthStore((s) => s.setUser)
  const setLoading = useAuthStore((s) => s.setLoading)
  const isLoading = useAuthStore((s) => s.isLoading)
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  const user = useAuthStore((s) => s.user)

  // Try to rehydrate user session on mount
  useEffect(() => {
    const rehydrate = async () => {
      const refreshToken = tokenStore.getRefresh()
      const accessToken = tokenStore.getAccess()
      if (!refreshToken) {
        setLoading(false)
        return
      }

      try {
        if (!accessToken) {
          const res = await authService.refresh(refreshToken)
          if (res?.accessToken) {
            tokenStore.setAccess(res.accessToken)
            if (res.refreshToken) tokenStore.setRefresh(res.refreshToken)
          }
        }
        const u = await authService.me()
        setUser(u)
      } catch {
        tokenStore.clearAll()
        setUser(null)
      } finally {
        setLoading(false)
      }
    }

    rehydrate()
  }, [setUser, setLoading])

  // Listen for session expiration
  useEffect(() => {
    const handler = () => {
      queryClient.clear()
      setUser(null)
      if (window.location.pathname !== '/login') {
        window.location.href = '/login'
      }
    }
    window.addEventListener('auth:session-expired', handler)
    return () => window.removeEventListener('auth:session-expired', handler)
  }, [setUser])

  if (isLoading) {
    return <FullPageSpinner />
  }

  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <VerificationPromptProvider>
        <ScrollToTop />
        <RouteMeta />
        <PlatformBootstrap />
        <ErrorBoundary>
          <Suspense fallback={<FullPageSpinner />}>
            <Routes>
              {/* Public routes */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<LandingPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/privacy" element={<FeatureRoute feature={FEATURES.LEGAL_PAGES}><LegalPage page="privacy" /></FeatureRoute>} />
                <Route path="/terms" element={<FeatureRoute feature={FEATURES.LEGAL_PAGES}><LegalPage page="terms" /></FeatureRoute>} />
                <Route path="/sectors/:code" element={<SectorPage />} />
                {/* Guests see the marketplace and directory as standalone public pages; signed-in users get them inside the dashboard layout below. */}
                {!isAuthenticated && (
                  <>
                    <Route path="/marketplace" element={<FeatureRoute feature={FEATURES.PRODUCT_CATALOG}><MarketplacePage /></FeatureRoute>} />
                    <Route path="/marketplace/:id" element={<FeatureRoute feature={FEATURES.PRODUCT_CATALOG}><ProductDetailPage /></FeatureRoute>} />
                    <Route path="/suppliers" element={<SupplierDirectoryPage />} />
                    <Route path="/suppliers/:companyId" element={<CompanyProfilePage />} />
                    <Route path="/buyers/:companyId" element={<CompanyProfilePage />} />
                    <Route path="/companies/:companyId" element={<CompanyProfilePage />} />
                    <Route path="/verification" element={<Navigate to="/onboarding/verification" replace />} />
                  </>
                )}
                <Route path="/login" element={isAuthenticated ? (user?.isSystemAdmin ? <Navigate to="/admin/analytics" replace /> : <Navigate to="/dashboard" replace />) : <LoginPage />} />
                <Route path="/register" element={isAuthenticated ? (user?.isSystemAdmin ? <Navigate to="/admin/analytics" replace /> : <Navigate to="/dashboard" replace />) : <RegisterPage />} />
                <Route path="/confirm-email" element={<ConfirmEmailPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
              </Route>

              {/* Protected routes */}
              <Route
                element={
                  isAuthenticated ? (
                    <AppLayout />
                  ) : (
                    <Navigate to="/login" replace />
                  )
                }
              >
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="marketplace" element={<FeatureRoute feature={FEATURES.PRODUCT_CATALOG} redirectTo="/dashboard"><MarketplacePage /></FeatureRoute>} />
                <Route path="marketplace/:id" element={<FeatureRoute feature={FEATURES.PRODUCT_CATALOG} redirectTo="/dashboard"><ProductDetailPage /></FeatureRoute>} />
                <Route path="catalog/my-products" element={<FeatureRoute feature={FEATURES.PRODUCT_CATALOG} redirectTo="/dashboard"><SupplierProductsPage /></FeatureRoute>} />
                <Route path="catalog" element={<FeatureRoute feature={FEATURES.PRODUCT_CATALOG} redirectTo="/dashboard"><Navigate to="/marketplace" replace /></FeatureRoute>} />
                <Route path="negotiations" element={<FeatureRoute feature={FEATURES.PRODUCT_NEGOTIATION} redirectTo="/dashboard"><NegotiationsPage /></FeatureRoute>} />
                <Route path="negotiations/:negotiationId" element={<FeatureRoute feature={FEATURES.PRODUCT_NEGOTIATION} redirectTo="/dashboard"><NegotiationDetailPage /></FeatureRoute>} />
                <Route path="suppliers" element={<SupplierDirectoryPage />} />
                <Route path="suppliers/:companyId" element={<CompanyProfilePage />} />
                <Route path="buyers/:companyId" element={<CompanyProfilePage />} />
                <Route path="companies/:companyId" element={<CompanyProfilePage />} />
                <Route path="verification" element={<Navigate to="/onboarding/verification" replace />} />
                <Route path="onboarding/company" element={<CompanyOnboardingPage />} />
                <Route path="onboarding/verification" element={<VerificationPage />} />

                {/* RFQs */}
                <Route path="rfqs" element={<RfqsPage />} />
                <Route path="rfqs/create" element={<CreateRfqPage />} />
                <Route path="rfqs/:rfqId" element={<RfqDetailPage />} />
                <Route path="rfqs/:rfqId/submit-offer" element={<SubmitOfferPage />} />

                {/* Offers */}
                <Route path="offers" element={<MyOffersPage />} />
                <Route path="offers/:offerId/revisions" element={<OfferRevisionsPage />} />
                <Route path="offers/:offerId/revise" element={<ReviseOfferPage />} />

                {/* Deals */}
                <Route path="deals" element={<DealsListPage />} />
                <Route path="deals/:dealId" element={<DealDetailPage />} />

                {/* Shipments */}
                <Route path="shipments" element={<ShipmentsListPage />} />
                <Route path="shipments/:shipmentId" element={<ShipmentDetailPage />} />

                {/* Notifications */}
                <Route path="notifications" element={<NotificationsPage />} />

                {/* Profile & Company settings */}
                <Route path="profile" element={<ProfilePage />} />
                <Route path="company" element={<CompanySettingsPage />} />
                <Route path="company/members" element={<Navigate to="/company?tab=members" replace />} />

                {/* Admin — nested under AdminLayout */}
                <Route
                  path="admin"
                  element={
                    user?.isSystemAdmin ? <AdminLayout /> : <Navigate to="/dashboard" replace />
                  }
                >
                  <Route index element={<Navigate to="/admin/analytics" replace />} />
                  <Route path="analytics" element={<AdminAnalyticsPage />} />
                  <Route path="governorates" element={<AdminGovernoratesPage />} />
                  <Route path="sectors" element={<Navigate to="/admin/catalog?tab=structure" replace />} />
                  <Route path="commission" element={<AdminCommissionPage />} />
                  <Route path="operations" element={<AdminOperationsPage />} />
                  <Route path="verification" element={<AdminVerificationPage />} />
                  <Route path="verification/:companyId" element={<AdminVerificationDetailPage />} />
                  <Route path="catalog" element={<AdminCatalogPage />} />
                  <Route path="disputes" element={<AdminDisputesPage />} />
                  <Route path="shipping" element={<FeatureRoute feature={FEATURES.ADMIN_SHIPPING_PARTNERS} redirectTo="/admin/analytics"><AdminShippingPage /></FeatureRoute>} />
                </Route>
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>

        <ToastContainer />
        <DemoAutofill />
        </VerificationPromptProvider>
      </BrowserRouter>
    </QueryClientProvider>
  )
}

export default App


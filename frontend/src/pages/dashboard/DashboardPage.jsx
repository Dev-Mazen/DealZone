import { useMemo } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  FileText,
  Handshake,
  AlertCircle,
  PlusCircle,
  ShieldCheck,
  Building2,
  Inbox,
  Send,
  Package,
  Layers,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react'
import { useAuthStore } from '../../store/authStore'
import { usePermissions } from '../../hooks/usePermissions'
import { useFeatureFlags, FEATURES } from '../../hooks/useFeatureFlags'
import { useTranslation } from '../../hooks/useTranslation'
import { useGovernorates } from '../../hooks/useGovernorates'
import ClosedSectorNotice from '../../components/dashboard/ClosedSectorNotice'
import { useFormat } from '../../hooks/useFormat'
import { rfqService } from '../../shared/api/services/rfqService'
import { offerService } from '../../shared/api/services/offerService'
import { dealService } from '../../shared/api/services/dealService'
import { negotiationService } from '../../shared/api/services/negotiationService'
import { companyService } from '../../shared/api/services/companyService'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { formatCurrency, formatDate } from '../../utils/format'
import { statusMeta, rfqStatusOf } from '../../utils/statusLabels'

const STALE = 60_000
const asItems = (d) => (Array.isArray(d) ? d : d?.items || d?.Items || [])

/* ------------------------------ UI pieces ------------------------------ */

function KpiCard({ to, icon: Icon, title, value, loading, attention = false, hint }) {
  const fmt = useFormat()
  const highlight = attention && value > 0
  return (
    <Link
      to={to}
      className={`group bg-white rounded-3xl p-5 border shadow-xs transition-all hover:shadow-md flex items-start gap-4 ${
        highlight ? 'border-amber-300 ring-1 ring-amber-200' : 'border-slate-200/80 hover:border-[#1266D6]'
      }`}
    >
      <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${highlight ? 'bg-amber-100 text-amber-700' : 'bg-[#EAF4FF] text-[#1266D6]'}`}>
        <Icon size={22} />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-slate-500 leading-snug">{title}</p>
        {loading ? (
          <div className="h-8 w-12 mt-1 bg-slate-100 rounded animate-pulse" />
        ) : (
          <p className="text-3xl font-extrabold text-[#06245B] leading-tight mt-0.5">{fmt.number(value ?? 0)}</p>
        )}
        {hint && <p className="text-[11px] text-slate-400 mt-0.5">{hint}</p>}
      </div>
    </Link>
  )
}

function ListPanel({ title, to, linkLabel, loading, isError, emptyText, children, footer }) {
  const rows = Array.isArray(children) ? children : children ? [children] : []
  return (
    <section className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between mb-4 gap-3">
          <h2 className="font-bold text-[#06245B] text-base">{title}</h2>
          {to && (
            <Link to={to} className="text-xs font-semibold text-[#1266D6] hover:underline shrink-0">
              {linkLabel}
            </Link>
          )}
        </div>
        <div className="space-y-3">
          {loading ? (
            [1, 2, 3].map((i) => (
              <div key={i} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 animate-pulse space-y-2">
                <div className="h-3 w-20 bg-slate-200 rounded" />
                <div className="h-4 w-44 bg-slate-200 rounded" />
              </div>
            ))
          ) : isError ? (
            <p className="text-xs text-red-500 py-6 text-center">{emptyText?.error}</p>
          ) : rows.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">{emptyText?.empty}</p>
          ) : (
            rows
          )}
        </div>
      </div>
      {footer && <div className="mt-4 pt-3 border-t border-slate-100">{footer}</div>}
    </section>
  )
}

const rowClass =
  'p-3.5 rounded-2xl bg-slate-50 border border-slate-100 hover:border-[#1266D6]/40 flex items-center justify-between gap-3 transition-colors'

/* -------------------------------- page -------------------------------- */

export default function DashboardPage() {
  const fmt = useFormat()
  const user = useAuthStore((s) => s.user)
  const { language, t: tr } = useTranslation()
  const isAr = language === 'ar'
  const { place } = useGovernorates(isAr)
  const { hasCompany, isVerified, isBuyer, isSupplier } = usePermissions()
  const { isEnabled } = useFeatureFlags()
  const showCatalog = isEnabled(FEATURES.PRODUCT_CATALOG)
  const showNegotiations = isEnabled(FEATURES.PRODUCT_NEGOTIATION)

  const isAdmin = !!user?.isSystemAdmin
  const companyId = (user?.company?.id || '').toLowerCase()
  const ready = hasCompany && isVerified && !isAdmin
  const buyerReady = ready && isBuyer
  const supplierReady = ready && isSupplier
  const Arrow = isAr ? ArrowLeft : ArrowRight

  // قوائم حديثة
  const rfqsMine = useQuery({ queryKey: ['rfqs', 'mine', { pageSize: 5 }], queryFn: () => rfqService.getMine({ pageNumber: 1, pageSize: 5 }), enabled: buyerReady, staleTime: STALE })
  const offersReceived = useQuery({ queryKey: ['offers', 'received', { pageSize: 5 }], queryFn: () => offerService.getReceived({ pageNumber: 1, pageSize: 5 }), enabled: buyerReady, staleTime: STALE })
  const rfqsOpen = useQuery({ queryKey: ['rfqs', 'discover', { pageSize: 5 }], queryFn: () => rfqService.discover({ pageNumber: 1, pageSize: 5 }), enabled: supplierReady, staleTime: STALE })
  const offersMine = useQuery({ queryKey: ['offers', 'mine', { pageSize: 5 }], queryFn: () => offerService.getMine({ pageNumber: 1, pageSize: 5 }), enabled: supplierReady, staleTime: STALE })
  const deals = useQuery({ queryKey: ['deals', 'mine', { pageSize: 5 }], queryFn: () => dealService.getMine({ pageNumber: 1, pageSize: 5 }), enabled: ready, staleTime: STALE })

  // أعداد حقيقية بفلتر الحالة من السيرفر (totalCount)
  const activeRfqs = useQuery({ queryKey: ['rfqs', 'mine', 'count', 'Published'], queryFn: () => rfqService.getMine({ status: 'Published', pageNumber: 1, pageSize: 1 }), enabled: buyerReady, staleTime: STALE })
  const pendingReceived = useQuery({ queryKey: ['offers', 'received', 'count', 'Submitted'], queryFn: () => offerService.getReceived({ status: 'Submitted', pageNumber: 1, pageSize: 1 }), enabled: buyerReady, staleTime: STALE })
  const pendingMine = useQuery({ queryKey: ['offers', 'mine', 'count', 'Submitted'], queryFn: () => offerService.getMine({ status: 'Submitted', pageNumber: 1, pageSize: 1 }), enabled: supplierReady, staleTime: STALE })
  const dealsAwaiting = useQuery({ queryKey: ['deals', 'mine', 'count', 'Confirmed'], queryFn: () => dealService.getMine({ status: 'Confirmed', pageNumber: 1, pageSize: 1 }), enabled: ready, staleTime: STALE })
  // P2 A-11: the unverified card states the verification route (documents or field visit).
  const verification = useQuery({ queryKey: ['company', 'verification'], queryFn: () => companyService.getVerificationStatus(), enabled: hasCompany && !isVerified && !user?.isSystemAdmin, staleTime: STALE })
  const negotiations = useQuery({ queryKey: ['negotiations', 'mine', { pageSize: 50 }], queryFn: () => negotiationService.getMine({ pageNumber: 1, pageSize: 50 }), enabled: ready && showNegotiations, staleTime: 30_000 })

  const awaitingStatus = isSupplier ? 'PendingSupplierResponse' : 'CounterofferPendingBuyerResponse'
  const negotiationsAwaiting = useMemo(
    () => asItems(negotiations.data).filter((n) => n.status === awaitingStatus).length,
    [negotiations.data, awaitingStatus]
  )

  // بعد كل الـ Hooks
  if (isAdmin) return <Navigate to="/admin/analytics" replace />

  if (!hasCompany) {
    return (
      <div className="max-w-2xl mx-auto py-12">
        <div className="bg-white rounded-3xl p-8 border border-[rgba(6,36,91,0.08)] shadow-xl text-center">
          <div className="w-20 h-20 mx-auto mb-6 bg-[#EAF4FF] rounded-2xl flex items-center justify-center">
            <Building2 size={40} className="text-[#1266D6]" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#06245B] mb-3">
            {tr('dashboard.completeYourCompanyProfile')}
          </h1>
          <p className="text-[#64748B] mb-8 max-w-lg mx-auto leading-relaxed">
            {tr('dashboard.toPublishRfqsSubmit')}
          </p>
          <Button as={Link} to="/onboarding/company" variant="primary" size="lg">
            {tr('dashboard.startCompanyOnboarding')}
          </Button>
        </div>
      </div>
    )
  }

  if (!isVerified) {
    const vs = verification.data?.companyVerificationStatus ?? user?.company?.verificationStatus
    // Backend statuses: Pending (not submitted yet), UnderReview, ChangesRequired, Rejected.
    const fieldVisit = verification.data?.verificationRoute === 'FieldVisit'
    const state =
      vs === 'Rejected' ? 'rejected'
        : vs === 'ChangesRequired' ? 'changes'
          : vs === 'Pending' ? 'notSubmitted'
            : fieldVisit ? 'fieldVisit'
              : 'pending'
    const copy = {
      pending: [tr('verification.status.UnderReview'), tr('dashboard.theDealzoneTeamIs'), tr('dashboard.viewDocumentStatus')],
      notSubmitted: [tr('dashboard.documentsNeeded'), tr('verification.dashboard.notSubmitted'), tr('dashboard.uploadDocuments')],
      fieldVisit: [tr('verification.route.FieldVisit'), tr('verification.dashboard.fieldVisitPending'), tr('verification.addMissingAnytime')],
      changes: [tr('verification.status.ChangesRequired'), tr('dashboard.theReviewTeamRequested'), tr('dashboard.updateDocuments')],
      rejected: [tr('dashboard.verificationRejected'), tr('dashboard.yourDocumentsWereNot'), tr('dashboard.viewNotes')],
    }[state]
    return (
      <div className="max-w-3xl mx-auto py-8 space-y-4">
        <ClosedSectorNotice company={user?.company} showVerifyHint />
        <div className="bg-white rounded-3xl p-8 border border-amber-200 shadow-lg flex flex-col sm:flex-row items-center sm:items-start gap-6">
          <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center shrink-0 border border-amber-200">
            <AlertCircle size={32} className="text-amber-500" />
          </div>
          <div className="text-center sm:text-start flex-1">
            <span className="inline-block px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold mb-3">{copy[0]}</span>
            <h1 className="text-xl font-bold text-[#06245B] mb-2">
              {tr('dashboard.companyVerificationIsRequired')}
            </h1>
            <p className="text-[#64748B] text-sm leading-relaxed mb-6">{copy[1]}</p>
            <div className="flex flex-wrap gap-3 justify-center sm:justify-start">
              <Button as={Link} to="/onboarding/verification" variant="primary" size="sm">{copy[2]}</Button>
              {showCatalog && (
                <Button as={Link} to="/catalog" variant="outline" size="sm">{tr('dashboard.browseCatalog')}</Button>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  const company = user?.company
  const location = place([company?.city, company?.governorate].filter(Boolean).join(', '))
  const dealRows = asItems(deals.data)

  const allKpis = isBuyer
    ? [
        { to: '/rfqs', icon: FileText, title: tr('dashboard.publishedRfqs'), q: activeRfqs, hint: tr('dashboard.receivingSupplierOffers') },
        { to: '/offers', icon: Inbox, title: tr('dashboard.offersAwaitingYourDecision'), q: pendingReceived, attention: true },
        { to: '/negotiations?f=action', icon: Handshake, title: tr('dashboard.negotiationsAwaitingYou'), value: negotiationsAwaiting, loading: negotiations.isLoading, attention: true },
        { to: '/deals', icon: CheckCircle2, title: tr('dashboard.dealsAwaitingConfirmation'), q: dealsAwaiting, attention: true },
      ]
    : [
        { to: '/rfqs', icon: Layers, title: tr('dashboard.rfqsAvailableToYou'), q: rfqsOpen, hint: tr('dashboard.includesThoseSentDirectly') },
        { to: '/offers', icon: Send, title: tr('dashboard.offersAwaitingBuyerDecision'), q: pendingMine },
        { to: '/negotiations?f=action', icon: Handshake, title: tr('dashboard.negotiationsAwaitingYou'), value: negotiationsAwaiting, loading: negotiations.isLoading, attention: true },
        { to: '/deals', icon: CheckCircle2, title: tr('dashboard.dealsAwaitingConfirmation'), q: dealsAwaiting, attention: true },
      ]
  const kpis = allKpis.filter((k) => showNegotiations || !k.to.startsWith('/negotiations'))

  const rfqRow = (rfq) => {
    const meta = statusMeta('rfq', rfqStatusOf(rfq), isAr)
    const direct = rfq.targetSupplierCompanyId && String(rfq.targetSupplierCompanyId).toLowerCase() === companyId
    return (
      <Link key={rfq.id} to={`/rfqs/${rfq.id}`} className={rowClass}>
        <div className="min-w-0">
          <span className="text-xs font-mono text-slate-400 block mb-0.5">{rfq.rfqNumber}</span>
          <span className="font-bold text-slate-800 text-sm block truncate">{rfq.title}</span>
          <span className="text-xs text-slate-500 block mt-0.5 truncate">
            {isSupplier ? `${tr('rfqs.buyer')}${rfq.buyerCompanyName ?? ''}` : formatDate(rfq.createdAtUtc)}
          </span>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {direct && <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">{tr('dashboard.sentToYou')}</span>}
          {isBuyer && <Badge variant={meta.variant}>{meta.label}</Badge>}
        </div>
      </Link>
    )
  }

  const offerRow = (offer) => {
    const meta = statusMeta('offer', offer.status, isAr)
    return (
      <Link key={offer.id} to="/offers" className={rowClass}>
        <div className="min-w-0">
          <span className="text-xs font-mono text-slate-400 block mb-0.5">{offer.offerNumber}</span>
          <span className="font-bold text-slate-800 text-sm block truncate">{offer.rfqTitle || offer.rfqNumber}</span>
          {isBuyer && <span className="text-xs text-[#1266D6] font-semibold block mt-0.5 truncate">{offer.supplierCompanyName}</span>}
        </div>
        <div className="text-end shrink-0 space-y-1">
          <span className="font-bold text-[#06245B] text-sm block">{fmt.currency(offer.totalAmount, offer.currency)}</span>
          <Badge variant={meta.variant} size="xs">{meta.label}</Badge>
        </div>
      </Link>
    )
  }

  const dealRow = (deal) => {
    const meta = statusMeta('deal', deal.status, isAr)
    const other = isBuyer ? deal.supplierCompanyName : deal.buyerCompanyName
    const amount = deal.totalAmount ?? deal.agreedPrice
    return (
      <Link key={deal.id} to={`/deals/${deal.id}`} className={rowClass}>
        <div className="min-w-0">
          <span className="text-xs font-mono text-slate-400 block mb-0.5">{deal.referenceNumber || deal.dealNumber}</span>
          <span className="font-bold text-slate-800 text-sm block truncate">{other}</span>
          <span className="text-xs text-slate-500 block mt-0.5">{formatDate(deal.createdAtUtc)}</span>
        </div>
        <div className="text-end shrink-0 space-y-1">
          {amount != null && <span className="font-bold text-[#06245B] text-sm block">{fmt.currency(amount, deal.currency)}</span>}
          <Badge variant={meta.variant} size="xs">{meta.label}</Badge>
        </div>
      </Link>
    )
  }

  const errText = { empty: '', error: tr('dashboard.couldNotLoad') }

  return (
    <div className="space-y-6 animate-fade-in">
      <ClosedSectorNotice company={company} />
      {/* Banner */}
      <div className="relative overflow-hidden bg-gradient-to-r from-[#06245B] via-[#0A3078] to-[#1266D6] rounded-3xl p-6 sm:p-8 text-white shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[#00D9F5] text-xs font-bold">
                <ShieldCheck size={14} />
                {tr('dashboard.verifiedCompany')}
              </span>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 border border-white/20 text-xs font-bold">
                {isBuyer ? tr('dashboard.buyerAccount') : tr('dashboard.supplierAccount')}
              </span>
            </div>
            <h1 className="flex items-center gap-2 text-2xl sm:text-3xl font-extrabold tracking-tight mb-1">
              <Avatar src={user?.avatarUrl} name={user?.fullName} size="sm" />
              <span className="min-w-0 break-words">
              {tr('dashboard.welcomeBack', { name: user?.fullName ?? '' })}
              </span>
            </h1>
            <p className="text-slate-200 text-sm truncate">
              {company?.tradeName || company?.legalName}
              {location && ` • ${location}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isBuyer ? (
              <>
                <Button as={Link} to="/rfqs/create" variant="primary" size="md" icon={<PlusCircle size={18} />} className="font-bold">
                  {tr('createRfq.newRfq')}
                </Button>
                {showCatalog && (
                  <Button as={Link} to="/marketplace" variant="outline-white" size="md">
                    {tr('dashboard.browseMarketplace')}
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button as={Link} to="/rfqs" variant="primary" size="md" icon={<Send size={18} />} className="font-bold">
                  {tr('dashboard.browseRfqs')}
                </Button>
                {showCatalog && (
                  <Button as={Link} to="/catalog/my-products" variant="outline-white" size="md" icon={<Package size={18} />}>
                    {tr('dashboard.myProducts')}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* KPIs: الأرقام كلها من البيانات الفعلية */}
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${kpis.length === 4 ? 'xl:grid-cols-4' : 'xl:grid-cols-3'} gap-4`}>
        {kpis.map((k) => (
          <KpiCard
            key={k.title}
            to={k.to}
            icon={k.icon}
            title={k.title}
            hint={k.hint}
            attention={k.attention}
            value={k.value ?? k.q?.data?.totalCount ?? 0}
            loading={k.loading ?? k.q?.isLoading}
          />
        ))}
      </div>

      {/* Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {isBuyer ? (
          <>
            <ListPanel
              title={tr('dashboard.recentRfqs')}
              to="/rfqs"
              linkLabel={tr('common.viewAll')}
              loading={rfqsMine.isLoading}
              isError={rfqsMine.isError}
              emptyText={{ ...errText, empty: tr('dashboard.noRfqsYet') }}
              footer={<Button as={Link} to="/rfqs/create" variant="primary" size="sm" fullWidth>{tr('rfq.create')}</Button>}
            >
              {asItems(rfqsMine.data).slice(0, 4).map(rfqRow)}
            </ListPanel>
            <ListPanel
              title={tr('dashboard.receivedOffers')}
              to="/offers"
              linkLabel={tr('common.viewAll')}
              loading={offersReceived.isLoading}
              isError={offersReceived.isError}
              emptyText={{ ...errText, empty: tr('dashboard.noOffersReceivedYet') }}
            >
              {asItems(offersReceived.data).slice(0, 4).map(offerRow)}
            </ListPanel>
          </>
        ) : (
          <>
            <ListPanel
              title={tr('dashboard.openRfqs')}
              to="/rfqs"
              linkLabel={tr('common.viewAll')}
              loading={rfqsOpen.isLoading}
              isError={rfqsOpen.isError}
              emptyText={{ ...errText, empty: tr('dashboard.noOpenRfqsRight') }}
            >
              {asItems(rfqsOpen.data).slice(0, 4).map(rfqRow)}
            </ListPanel>
            <ListPanel
              title={tr('dashboard.mySubmittedOffers')}
              to="/offers"
              linkLabel={tr('common.viewAll')}
              loading={offersMine.isLoading}
              isError={offersMine.isError}
              emptyText={{ ...errText, empty: tr('dashboard.noOffersSubmittedYet') }}
            >
              {asItems(offersMine.data).slice(0, 4).map(offerRow)}
            </ListPanel>
          </>
        )}
      </div>

      <ListPanel
        title={isBuyer ? tr('dashboard.recentPurchasingDeals') : tr('dashboard.recentSalesDeals')}
        to="/deals"
        linkLabel={tr('common.viewAll')}
        loading={deals.isLoading}
        isError={deals.isError}
        emptyText={{ ...errText, empty: tr('dashboard.noDealsYetThey') }}
        footer={
          <Link to="/deals" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1266D6] hover:text-[#06245B]">
            {tr('dashboard.manageDeals')} <Arrow size={14} />
          </Link>
        }
      >
        {dealRows.slice(0, 5).map(dealRow)}
      </ListPanel>
    </div>
  )
}
import Avatar from '../../components/ui/Avatar'

import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  TrendingUp,
  Building2,
  FileText,
  Handshake,
  AlertTriangle,
  Download,
  Calendar,
  CheckCircle,
  Clock,
  XCircle,
  ShieldCheck,
  RefreshCw,
  Users,
} from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import { useSectorLabel } from '../../hooks/useLabels'
import { useToast } from '../../hooks/useToast'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import StatKpiCard from '../../components/charts/StatKpiCard'
import BarChart from '../../components/charts/BarChart'
import DonutChart from '../../components/charts/DonutChart'
import { PageSpinner } from '../../components/ui/Spinner'
import { formatCurrency, formatDate } from '../../utils/format'
import { useFormat } from '../../hooks/useFormat'

export default function AdminAnalyticsPage() {
  const { language, t: tx } = useTranslation()
  const sectorLabel = useSectorLabel()
  const isAr = language === 'ar'
  const fmt = useFormat()
  const toast = useToast()

  const [dateRange, setDateRange] = useState('all') // 'all', '30d', '90d', 'year'
  const [downloadingCompanies, setDownloadingCompanies] = useState(false)
  const [downloadingDeals, setDownloadingDeals] = useState(false)

  // Compute fromDate based on selection (stabilized with useMemo)
  const fromDate = useMemo(() => {
    if (dateRange === 'all') return undefined
    const now = new Date()
    if (dateRange === '30d') {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 30, 0, 0, 0)
      return d.toISOString()
    }
    if (dateRange === '90d') {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 90, 0, 0, 0)
      return d.toISOString()
    }
    if (dateRange === 'year') {
      return new Date(now.getFullYear(), 0, 1, 0, 0, 0).toISOString()
    }
    return undefined
  }, [dateRange])

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ['admin', 'analytics', dateRange],
    queryFn: () => adminService.getAnalytics({ fromDate }),
    staleTime: 60_000,
    placeholderData: (previousData) => previousData,
  })

  // Export Companies CSV
  const handleExportCompanies = async () => {
    setDownloadingCompanies(true)
    try {
      const blob = await adminService.exportCompaniesCsv()
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `dealzone-companies-${new Date().toISOString().slice(0, 10)}.csv`)
      document.body.appendChild(link)
      link.click()
      link.parentNode.removeChild(link)
      toast.success(tx('adminAnalytics.companiesReportExported'))
    } catch (err) {
      toast.error(tx('adminAnalytics.failedToExportCompanies'))
    } finally {
      setDownloadingCompanies(false)
    }
  }

  // Export Deals CSV
  const handleExportDeals = async () => {
    setDownloadingDeals(true)
    try {
      const blob = await adminService.exportDealsCsv()
      const url = window.URL.createObjectURL(new Blob([blob], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.setAttribute('download', `dealzone-deals-${new Date().toISOString().slice(0, 10)}.csv`)
      document.body.appendChild(link)
      link.click()
      link.parentNode.removeChild(link)
      toast.success(tx('adminAnalytics.dealsReportExported'))
    } catch (err) {
      toast.error(tx('adminAnalytics.failedToExportDeals'))
    } finally {
      setDownloadingDeals(false)
    }
  }

  if (isLoading && !data) return <PageSpinner />

  const kpis = data?.kpis
  const sectors = data?.sectors || []
  const activity = data?.activity || []

  // Transform activity data for BarChart
  // P2 T-08: the month name is written here, in the user's language (the server sends the month's start date).
  const activityChartData = activity.map((a) => ({
    label: a.periodStartUtc ? fmt.month(a.periodStartUtc) : a.period,
    value: a.newDeals,
  }))

  // Transform sectors for DonutChart
  const sectorColors = ['#06245B', '#1266D6', '#00D9F5', '#10B981', '#F59E0B', '#8B5CF6']
  const sectorChartData = sectors.slice(0, 6).map((s, idx) => ({
    label: sectorLabel(s.sector),
    value: s.companyCount || s.rfqCount || 1,
    color: sectorColors[idx % sectorColors.length],
  }))

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Top Controls: Date Filters & Professional Export Actions */}
      <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Date Filter Tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-slate-500 me-2 flex items-center gap-1.5">
            <Calendar size={14} className="text-[#1266D6]" />
            {tx('adminAnalytics.timePeriod')}
          </span>
          <div className="inline-flex rounded-2xl bg-slate-100 p-1 text-xs font-bold">
            <button
              onClick={() => setDateRange('all')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                dateRange === 'all'
                  ? 'bg-white text-[#06245B] shadow-xs'
                  : 'text-slate-600 hover:text-[#06245B]'
              }`}
            >
              {tx('adminAnalytics.allTime')}
            </button>
            <button
              onClick={() => setDateRange('year')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                dateRange === 'year'
                  ? 'bg-white text-[#06245B] shadow-xs'
                  : 'text-slate-600 hover:text-[#06245B]'
              }`}
            >
              {tx('adminAnalytics.thisYear')}
            </button>
            <button
              onClick={() => setDateRange('90d')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                dateRange === '90d'
                  ? 'bg-white text-[#06245B] shadow-xs'
                  : 'text-slate-600 hover:text-[#06245B]'
              }`}
            >
              {tx('adminAnalytics.last90Days')}
            </button>
            <button
              onClick={() => setDateRange('30d')}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                dateRange === '30d'
                  ? 'bg-white text-[#06245B] shadow-xs'
                  : 'text-slate-600 hover:text-[#06245B]'
              }`}
            >
              {tx('adminAnalytics.last30Days')}
            </button>
          </div>

          <button
            onClick={() => refetch()}
            className="p-2 rounded-xl text-slate-400 hover:text-[#06245B] hover:bg-slate-100 transition-colors"
            title={tx('adminAnalytics.refreshData')}
          >
            <RefreshCw size={14} className={isFetching ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Real Data Export Actions */}
        <div className="flex items-center gap-2.5 flex-wrap w-full md:w-auto justify-end">
          <Button
            variant="outline"
            size="sm"
            icon={<Download size={15} />}
            onClick={handleExportCompanies}
            loading={downloadingCompanies}
            className="text-xs font-semibold"
          >
            {tx('admin.exportCompanies')}
          </Button>

          <Button
            variant="primary"
            size="sm"
            icon={<Download size={15} />}
            onClick={handleExportDeals}
            loading={downloadingDeals}
            className="text-xs font-bold"
          >
            {tx('adminAnalytics.exportDealsCsv')}
          </Button>
        </div>
      </div>

      {/* KPI Section 1: Macro Volume & Marketplace Activity */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
        <StatKpiCard
          title={tx('adminAnalytics.tradedVolumeEgp')}
          value={formatCurrency(kpis?.totalTradedVolumeEgp || 0, isAr ? 'ar' : 'en')}
          change={`${kpis?.completedDeals || 0} ${tx('adminAnalytics.completed')}`}
          isPositive={true}
          period={tx('adminAnalytics.confirmedContracts')}
          icon={TrendingUp}
          loading={isLoading}
        />

        <StatKpiCard
          title={tx('adminAnalytics.registeredEnterprises')}
          value={kpis?.totalCompanies || 0}
          change={`${kpis?.verifiedCompanies || 0} ${tx('adminAnalytics.verified')}`}
          isPositive={true}
          period={tx('adminAnalytics.pendingcompaniesPendingReview', { pendingCompanies: kpis?.pendingCompanies || 0 })}
          icon={Building2}
          loading={isLoading}
        />

        <StatKpiCard
          title={tx('adminAnalytics.totalRfqsPublished')}
          value={kpis?.totalRfqs || 0}
          change={`${kpis?.openRfqs || 0} ${tx('adminAnalytics.open')}`}
          isPositive={true}
          period={tx('adminAnalytics.currentlyAcceptingOffers')}
          icon={FileText}
          loading={isLoading}
        />

        <StatKpiCard
          title={tx('analytics.confirmedOrders')}
          value={kpis?.totalDeals || 0}
          change={`${kpis?.inProgressDeals || 0} ${tx('adminAnalytics.inProgress')}`}
          isPositive={true}
          period={tx('adminAnalytics.disputeddealsOpenDisputes', { disputedDeals: kpis?.disputedDeals || 0 })}
          icon={Handshake}
          loading={isLoading}
        />
      </div>

      {/* KPI Section 2: Detailed Status Grids */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Companies Verification Breakdown */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#06245B] text-sm">
              {tx('adminAnalytics.companyVerificationStatus')}
            </h3>
            <ShieldCheck size={18} className="text-[#1266D6]" />
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 text-emerald-900">
              <span className="flex items-center gap-2">
                <CheckCircle size={14} className="text-emerald-600" />
                {tx('adminAnalytics.verifiedActive')}
              </span>
              <span className="font-mono font-bold">{kpis?.verifiedCompanies || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50 text-amber-900">
              <span className="flex items-center gap-2">
                <Clock size={14} className="text-amber-600" />
                {tx('adminAnalytics.pendingVerification')}
              </span>
              <span className="font-mono font-bold">{kpis?.pendingCompanies || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-blue-50 text-blue-900">
              <span className="flex items-center gap-2">
                <AlertTriangle size={14} className="text-[#1266D6]" />
                {tx('adminAnalytics.modificationsRequired')}
              </span>
              <span className="font-mono font-bold">{kpis?.changesRequiredCompanies || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-rose-50 text-rose-900">
              <span className="flex items-center gap-2">
                <XCircle size={14} className="text-rose-600" />
                {tx('adminAnalytics.rejected')}
              </span>
              <span className="font-mono font-bold">{kpis?.rejectedCompanies || 0}</span>
            </div>
          </div>
        </div>

        {/* Commercial Liquidity: Quotes & Offers */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#06245B] text-sm">
              {tx('adminAnalytics.quotationActivity')}
            </h3>
            <Users size={18} className="text-[#1266D6]" />
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 text-slate-800">
              <span>{tx('adminAnalytics.totalQuotesSubmitted')}</span>
              <span className="font-mono font-bold text-[#06245B]">{kpis?.totalOffers || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 text-emerald-900">
              <span>{tx('adminAnalytics.acceptedOffers')}</span>
              <span className="font-mono font-bold">{kpis?.acceptedOffers || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-blue-50 text-blue-900">
              <span>{tx('adminAnalytics.pendingReview')}</span>
              <span className="font-mono font-bold">{kpis?.submittedOffers || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 text-slate-500">
              <span>{tx('adminAnalytics.rejectedSuperseded')}</span>
              <span className="font-mono font-bold">{kpis?.rejectedOffers || 0}</span>
            </div>
          </div>
        </div>

        {/* Dispute Resolution & Mediation */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-[#06245B] text-sm">
              {tx('adminAnalytics.disputeMediation')}
            </h3>
            <AlertTriangle size={18} className="text-amber-500" />
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 text-slate-800">
              <span>{tx('adminAnalytics.totalCasesRaised')}</span>
              <span className="font-mono font-bold text-[#06245B]">{kpis?.totalDisputes || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50 text-amber-900">
              <span>{tx('adminAnalytics.openUnderInvestigation')}</span>
              <span className="font-mono font-bold">{kpis?.openDisputes || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50 text-emerald-900">
              <span>{tx('adminAnalytics.resolvedMediated')}</span>
              <span className="font-mono font-bold">{kpis?.resolvedDisputes || 0}</span>
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 text-slate-500">
              <span>{tx('adminAnalytics.resolutionRate')}</span>
              <span className="font-mono font-bold">
                {kpis?.totalDisputes ? `${Math.round(((kpis.resolvedDisputes || 0) / kpis.totalDisputes) * 100)}%` : '100%'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Analytics Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Activity Over Time BarChart */}
        <div className="lg:col-span-2 bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-bold text-[#06245B] text-base">
                {tx('adminAnalytics.monthlyDealFormationVolume')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {tx('analytics.confirmedOrdersPerMonth')}
              </p>
            </div>
          </div>

          {activityChartData.length > 0 ? (
            <BarChart
              data={activityChartData}
              height={230}
              valueFormatter={(v) => `${v} ${tx('dealsList.deals')}`}
            />
          ) : (
            <p className="text-xs text-slate-400 py-12 text-center">
              {tx('adminAnalytics.insufficientHistoricalActivity')}
            </p>
          )}
        </div>

        {/* Sector Distribution DonutChart */}
        <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs flex flex-col justify-between">
          <div>
            <h3 className="font-bold text-[#06245B] text-base mb-1">
              {tx('adminAnalytics.enterpriseIndustrySectors')}
            </h3>
            <p className="text-xs text-slate-500 mb-6">
              {tx('adminAnalytics.distributionOfVettedCompanies')}
            </p>
          </div>

          {sectorChartData.length > 0 ? (
            <DonutChart
              data={sectorChartData}
              centerLabel={tx('admin.sectors.nav')}
              centerValue={String(sectors.length)}
              size={150}
              strokeWidth={20}
              layout="vertical"
            />
          ) : (
            <p className="text-xs text-slate-400 py-12 text-center">
              {tx('adminAnalytics.noSectorDistributionData')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

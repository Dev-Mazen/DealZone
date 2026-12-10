import { useState, useEffect, useMemo } from 'react'
import { useGovernorates } from '../../hooks/useGovernorates'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import {
  Truck,
  Package,
  Calendar,
  MapPin,
  Clock,
  CheckCircle,
  Building2,
  Search,
  Filter,
  ArrowRight,
  ArrowLeft,
  FileText,
  ShieldCheck,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import { usePermissions } from '../../hooks/usePermissions'
import { shipmentService } from '../../shared/api/services/dealService'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import EmptyState from '../../components/ui/EmptyState'
import { PageSpinner } from '../../components/ui/Spinner'
import { formatDate } from '../../utils/format'
import { enumLabel } from '../../hooks/useLabels'

const statusVariant = {
  Pending: 'warning',
  Assigned: 'info',
  PickedUp: 'cyan',
  InTransit: 'cyan',
  OutForDelivery: 'info',
  Delivered: 'success',
  Failed: 'error',
  Cancelled: 'error',
}

const statusOptions = [
  { value: '', labelKey: 'rfqs.allStatuses' },
  { value: 'Pending', labelKey: 'shipmentsList.pending' },
  { value: 'Assigned', labelKey: 'shipmentsList.assigned' },
  { value: 'PickedUp', labelKey: 'shipmentsList.pickedUp2' },
  { value: 'InTransit', labelKey: 'shipmentsList.inTransit' },
  { value: 'OutForDelivery', labelKey: 'shipmentsList.outForDelivery' },
  { value: 'Delivered', labelKey: 'orderStatus.Delivered' },
  { value: 'Failed', labelKey: 'shipmentsList.failed' },
  { value: 'Cancelled', labelKey: 'deal.status.cancelled' },
]

const getStatusLabel = (status, t) => {
  const opt = statusOptions.find((o) => o.value === status)
  return opt ? t(opt.labelKey) : status
}

export default function ShipmentsListPage() {
  const { language, t: tx } = useTranslation()
  const isAr = language === 'ar'
  const { place } = useGovernorates(isAr)
  const navigate = useNavigate()
  const { isBuyerOnly, isSupplierOnly, hasBothCapabilities, hasCompany, isVerified } = usePermissions()

  const [filterRole, setFilterRole] = useState(
    isSupplierOnly ? 'supplier' : isBuyerOnly ? 'buyer' : 'all'
  )
  const [statusFilter, setStatusFilter] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [pageNumber, setPageNumber] = useState(1)
  const pageSize = 10

  useEffect(() => {
    if (isSupplierOnly && filterRole !== 'supplier') {
      setFilterRole('supplier')
    } else if (isBuyerOnly && filterRole !== 'buyer') {
      setFilterRole('buyer')
    }
  }, [isSupplierOnly, isBuyerOnly, filterRole])

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['shipments', 'mine', { role: filterRole, status: statusFilter, search: searchQuery.trim(), pageNumber, pageSize }],
    queryFn: () => shipmentService.getMine({
      role: filterRole === 'all' ? undefined : filterRole,
      status: statusFilter || undefined,
      search: searchQuery.trim() || undefined,
      pageNumber,
      pageSize,
    }),
    enabled: hasCompany && isVerified,
    retry: 1,
  })

  const shipments = data?.items ?? []
  const filteredShipments = shipments

  // Company onboarding wall check
  if (!hasCompany) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center">
        <div className="w-16 h-16 bg-blue-50 text-[#1266D6] rounded-2xl flex items-center justify-center mx-auto mb-4 border border-blue-200">
          <Building2 size={32} />
        </div>
        <h2 className="text-xl font-bold text-[#06245B] mb-2">
          {tx('shipmentsList.companyProfileRequired')}
        </h2>
        <p className="text-sm text-[#64748B] mb-6">
          {tx('shipmentsList.toTrackHeavyHaulage')}
        </p>
        <Button as={Link} to="/onboarding" variant="primary" size="md">
          {tx('dealsList.createCompanyProfile')}
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Verification Notice Banner */}
      {!isVerified && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <ShieldCheck size={20} />
            </div>
            <div>
              <p className="text-xs font-bold text-amber-900">
                {tx('shipmentsList.companyAccountInPreview')}
              </p>
              <p className="text-[11px] text-amber-700 mt-0.5">
                {tx('verification.gateShort')}
              </p>
            </div>
          </div>
          <Button as={Link} to="/onboarding/verification" size="xs" variant="primary" className="shrink-0">
            {tx('dealsList.verifyAccount')}
          </Button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-[#06245B]">
              {filterRole === 'buyer'
                ? tx('shipmentsList.inboundFactoryConsignments')
                : filterRole === 'supplier'
                ? tx('shipmentsList.outboundDispatches')
                : tx('shipmentsList.industrialShipmentsLogistics')}
            </h1>
            <Badge variant="cyan">
              {isLoading ? '...' : `${filteredShipments.length} ${tx('shipmentsList.shipments')}`}
            </Badge>
          </div>
          <p className="text-sm text-[#64748B] mt-1">
            {tx('shipmentsList.trackHeavyHaulageMaterial')}
          </p>
        </div>

        {/* Tab switch for dual roles */}
        {hasBothCapabilities && (
          <div className="inline-flex rounded-2xl bg-slate-100 p-1.5 text-xs font-bold shrink-0">
            <button
              onClick={() => {
                setFilterRole('all')
                setPageNumber(1)
              }}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                filterRole === 'all'
                  ? 'bg-white text-[#06245B] shadow-sm'
                  : 'text-slate-600 hover:text-[#06245B]'
              }`}
            >
              {tx('shipmentsList.allShipments')}
            </button>
            <button
              onClick={() => {
                setFilterRole('buyer')
                setPageNumber(1)
              }}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                filterRole === 'buyer'
                  ? 'bg-white text-[#06245B] shadow-sm'
                  : 'text-slate-600 hover:text-[#06245B]'
              }`}
            >
              {tx('shipmentsList.inboundBuyer')}
            </button>
            <button
              onClick={() => {
                setFilterRole('supplier')
                setPageNumber(1)
              }}
              className={`px-3 py-1.5 rounded-xl transition-all ${
                filterRole === 'supplier'
                  ? 'bg-white text-[#06245B] shadow-sm'
                  : 'text-slate-600 hover:text-[#06245B]'
              }`}
            >
              {tx('shipmentsList.outboundSupplier')}
            </button>
          </div>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="relative w-full md:w-80">
          <Search size={16} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value)
              setPageNumber(1)
            }}
            placeholder={
              tx('shipmentsList.searchByShipmentMaterial')
            }
            className="w-full ps-10 pe-4 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:border-[#1266D6] focus:bg-white transition-all"
          />
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
          <div className="flex items-center gap-2">
            <Filter size={14} className="text-slate-400" />
            <span className="text-xs font-semibold text-slate-500">
              {tx('dealsList.status')}
            </span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value)
                setPageNumber(1)
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:border-[#1266D6] bg-white text-slate-800"
            >
              {statusOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {tx(opt.labelKey)}
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs text-slate-400 font-mono">
            {isLoading ? '...' : `${filteredShipments.length} ${tx('shipmentsList.shipments')}`}
          </span>
        </div>
      </div>

      {/* Error State */}
      {error && !isLoading && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <AlertCircle className="text-red-500 shrink-0" size={20} />
            <div>
              <p className="text-xs font-bold text-red-900">
                {tx('shipmentsList.failedToLoadShipments')}
              </p>
              <p className="text-[11px] text-red-700 mt-0.5">
                {error?.problem?.detail || error?.message || (tx('dealsList.pleaseTryAgainLater'))}
              </p>
            </div>
          </div>
          <Button size="xs" variant="outline" onClick={() => refetch()}>
            {tx('myOffers.retry')}
          </Button>
        </div>
      )}

      {/* Loading State */}
      {isLoading && <PageSpinner />}

      {/* Empty State */}
      {!isLoading && !error && filteredShipments.length === 0 && (
        <EmptyState
          icon={Truck}
          title={tx('shipmentsList.noShipmentsFound')}
          description={
            tx('shipmentsList.shipmentManifestsAreAutomatically')
          }
          action={
            <Button as={Link} to="/deals" variant="primary">
              {tx('shipmentsList.viewDeals')}
            </Button>
          }
        />
      )}

      {/* Shipments Grid */}
      {!isLoading && !error && filteredShipments.length > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredShipments.map((shp) => (
              <div
                key={shp.id}
                onClick={() => navigate(`/deals/${shp.dealId}#shipment-tracking`)}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 hover:border-[#1266D6] hover:shadow-lg transition-all duration-200 cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="text-xs font-mono font-bold text-[#1266D6] bg-blue-50 px-2 py-0.5 rounded-md">
                          {shp.shipmentNumber}
                        </span>
                        <span className="text-xs font-mono text-slate-400">
                          {shp.referenceNumber || shp.dealNumber}
                        </span>
                        {shp.arrangement && (
                          <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                            {enumLabel('arrangement', shp.arrangement, isAr ? 'ar' : 'en')}
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-[#06245B] text-base group-hover:text-[#1266D6] transition-colors">
                        {shp.materialTitle}
                      </h3>
                    </div>

                    <Badge variant={statusVariant[shp.status] || 'info'}>
                      {getStatusLabel(shp.status, tx)}
                    </Badge>
                  </div>

                  {/* Logistics details */}
                  <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-100 space-y-2 mb-4 text-xs text-slate-600">
                    {shp.originLocation && (
                      <div className="flex items-center gap-2">
                        <MapPin size={14} className="text-slate-400 shrink-0" />
                        <span className="text-slate-400">{tx('shipmentsList.origin')}</span>
                        <span className="text-slate-700 truncate">{place(shp.originLocation)}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <MapPin size={14} className="text-rose-500 shrink-0" />
                      <span className="text-slate-400">{tx('shipmentsList.destination')}</span>
                      <strong className="text-slate-800 truncate">{place(shp.destinationLocation)}</strong>
                    </div>
                  </div>

                  {/* Timestamps */}
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <div className="flex items-center gap-1.5">
                      <Clock size={13} className="text-[#1266D6]" />
                      <span>
                        {tx('shipmentsList.eta')}
                        <strong className="text-[#06245B]">{formatDate(shp.estimatedDeliveryDateUtc)}</strong>
                      </span>
                    </div>

                    {shp.pickupDateUtc && (
                      <span className="text-[11px] text-slate-400">
                        {tx('shipmentsList.pickedUp')}
                        {formatDate(shp.pickupDateUtc)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Footer */}
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#1266D6] flex items-center gap-1 group-hover:underline">
                    <span>{tx('shipmentsList.trackRouteWaybill')}</span>
                    {isAr ? <ArrowLeft size={13} /> : <ArrowRight size={13} />}
                  </span>

                  <Button size="xs" variant="primary">
                    {tx('shipmentsList.viewManifest')}
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {data?.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <Button
                variant="outline"
                size="sm"
                icon={<ChevronLeft size={16} />}
                disabled={pageNumber <= 1}
                onClick={() => setPageNumber((p) => p - 1)}
              >
                {tx('common.previous')}
              </Button>
              <span className="text-xs text-slate-500 font-mono">
                {tx('myOffers.pagenumberTotalpages', { pageNumber, totalPages: data.totalPages })}
              </span>
              <Button
                variant="outline"
                size="sm"
                iconEnd={<ChevronRight size={16} />}
                disabled={pageNumber >= data.totalPages}
                onClick={() => setPageNumber((p) => p + 1)}
              >
                {tx('common.next')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

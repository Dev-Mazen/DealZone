import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, Layers, Scale, ShoppingBag } from 'lucide-react'
import { catalogService } from '../../shared/api/services/catalogService'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Modal, { ConfirmModal } from '../../components/ui/Modal'
import { PageSpinner } from '../../components/ui/Spinner'
import { useToast } from '../../hooks/useToast'
import { formatCurrency } from '../../utils/format'
import AdminCatalogTree from './AdminCatalogTree'
import DemoFillButton from '../../components/common/DemoAutofill'

const TABS = ['structure', 'units', 'products']
// Round two D: the old Sectors and Categories tabs are one tree now; their links keep working.
const LEGACY_TABS = { sectors: 'structure', categories: 'structure', tree: 'structure' }

export default function AdminCatalogPage() {
  const { language, t: tx } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()
  // The sectors/categories tree is the first tab; ?tab= makes each tab linkable (the old /admin/sectors redirects here).
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = LEGACY_TABS[searchParams.get('tab')] || searchParams.get('tab')
  const activeTab = TABS.includes(requestedTab) ? requestedTab : 'structure'
  const setActiveTab = (tab) => setSearchParams({ tab }, { replace: true })

  // Modals state
  const [deleteTarget, setDeleteTarget] = useState(null)

  const [showAddUnit, setShowAddUnit] = useState(false)
  const [newUnit, setNewUnit] = useState({ nameEn: '', nameAr: '', code: '', symbolEn: '', symbolAr: '' })


  // Queries
  const { data: units, isLoading: loadingUnits } = useQuery({
    queryKey: ['admin', 'catalog', 'units'],
    queryFn: catalogService.getUnits,
  })

  const { data: productsData, isLoading: loadingProducts } = useQuery({
    queryKey: ['admin', 'catalog', 'products'],
    queryFn: () => adminService.getAdminProducts({ pageNumber: 1, pageSize: 100 }),
    enabled: activeTab === 'products',
  })

  // Unit Mutations
  const createUnitMutation = useMutation({
    mutationFn: (data) => catalogService.createUnit(data),
    onSuccess: () => {
      toast.success(tx('adminCatalog.unitCreated'))
      setShowAddUnit(false)
      setNewUnit({ nameEn: '', nameAr: '', code: '', symbolEn: '', symbolAr: '' })
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'units'] })
    },
    onError: (err) => toast.error(err?.problem?.detail || tx('adminCatalog.createUnitFailed')),
  })

  const deleteUnitMutation = useMutation({
    mutationFn: (id) => catalogService.deleteUnit(id),
    onSuccess: () => {
      toast.success(tx('adminCatalog.unitDeleted'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'units'] })
    },
    onError: (err) => toast.error(err?.problem?.detail || tx('adminCatalog.deleteUnitFailed')),
  })

  if (loadingUnits) return <PageSpinner />
  return (
    <div className="space-y-6">
      {/* Sub Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveTab('structure')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
            activeTab === 'structure'
              ? 'bg-[#06245B] text-white shadow-sm'
              : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#EAF4FF]'
          }`}
        >
          <Layers size={16} />
          {tx('adminCatalog.tab.tree')}
        </button>

        <button
          onClick={() => setActiveTab('units')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
            activeTab === 'units'
              ? 'bg-[#06245B] text-white shadow-sm'
              : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#EAF4FF]'
          }`}
        >
          <Scale size={16} />
          {tx('adminCatalog.tab.units', { count: units?.length || 0 })}
        </button>

        <button
          onClick={() => setActiveTab('products')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
            activeTab === 'products'
              ? 'bg-[#06245B] text-white shadow-sm'
              : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#EAF4FF]'
          }`}
        >
          <ShoppingBag size={16} />
          {tx('title.marketplace')} ({productsData?.totalCount ?? 0})
        </button>
      </div>

      {/* Tab: one tree, sectors with their categories (open/close, archive) */}
      {activeTab === 'structure' && <AdminCatalogTree />}

      {/* Tab: Units */}
      {activeTab === 'units' && (
        <Card noPadding>
          <div className="p-4 border-b border-[rgba(6,36,91,0.06)] flex items-center justify-between">
            <h3 className="font-semibold text-[#06245B]">{tx('adminCatalog.units')}</h3>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus size={16} />}
              onClick={() => setShowAddUnit(true)}
            >
              {tx('adminCatalog.btn.addUnit')}
            </Button>
          </div>
          <div className="divide-y divide-[rgba(6,36,91,0.06)]">
            {units?.map((u) => (
              <div key={u.id} className="p-4 flex items-center justify-between hover:bg-[#F8FAFC]">
                <div>
                  <p className="font-semibold text-sm text-[#06245B]">{u.nameEn} ({u.symbolEn}) · {u.nameAr} ({u.symbolAr})</p>
                  <span className="text-xs font-mono text-[#64748B]">{tx('adminCatalog.code')}: {u.code}</span>
                </div>
                <button
                  onClick={() => setDeleteTarget({ type: 'unit', id: u.id, name: isAr ? u.nameAr || u.nameEn : u.nameEn || u.nameAr })}
                  className="p-1.5 rounded-lg text-[#EF4444] hover:bg-red-50 transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Tab: Products (admin view — all products including inactive/unverified) */}
      {activeTab === 'products' && (
        <Card noPadding>
          <div className="p-4 border-b border-[rgba(6,36,91,0.06)] flex items-center justify-between">
            <h3 className="font-semibold text-[#06245B]">
              {tx('adminCatalog.allCatalogProducts')}
            </h3>
            <span className="text-xs text-[#64748B]">
              {tx('adminCatalog.includesInactiveProductsUnverified')}
            </span>
          </div>
          {loadingProducts ? (
            <div className="p-8 text-center text-[#64748B] text-sm">{tx('adminCatalog.loading')}</div>
          ) : (
            <div className="divide-y divide-[rgba(6,36,91,0.06)]">
              {productsData?.items?.length === 0 && (
                <div className="p-8 text-center text-[#64748B] text-sm">
                  {tx('adminCatalog.noCatalogProductsYet')}
                </div>
              )}
              {productsData?.items?.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between hover:bg-[#F8FAFC]">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-semibold text-sm text-[#06245B] truncate">
                        {p.nameEn || p.nameAr || p.sku || p.id}
                      </p>
                      {!p.isActive && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-600">
                          {tx('adminCatalog.inactive')}
                        </span>
                      )}
                      {!p.isSupplierVerified && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                          {tx('adminCatalog.unverifiedSupplier')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {p.supplierCompanyName && <span>{p.supplierCompanyName} · </span>}
                      {p.categoryNameEn && <span>{p.categoryNameEn} · </span>}
                      {p.unitPrice != null
                        ? <span>{formatCurrency(p.unitPrice, isAr ? 'ar' : 'en', undefined, p.currency)} / {p.unit}</span>
                        : <span className="italic">{tx('adminCatalog.onRequest')}</span>}
                      {p.sku && <span className="font-mono ml-2">· {tx('common.sku')}: {p.sku}</span>}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return
          if (deleteTarget.type === 'unit') deleteUnitMutation.mutate(deleteTarget.id)
          setDeleteTarget(null)
        }}
        title={tx('adminCatalog.confirmUnitDeletion')}
        message={
          tx('adminCatalog.areYouSureYou', { name: deleteTarget?.name })
        }
        confirmLabel={tx('adminCatalog.delete')}
        cancelLabel={tx('common.cancel')}
        variant="danger"
        loading={deleteUnitMutation.isPending}
      />

      {/* Add Unit Modal */}
      <Modal open={showAddUnit} onClose={() => setShowAddUnit(false)} title={tx('adminCatalog.addUnit')}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createUnitMutation.mutate(newUnit)
          }}
          className="space-y-4"
        >
          <DemoFillButton />
          <Input
            label={tx('adminCatalog.nameEn')}
            value={newUnit.nameEn}
            onChange={(e) => setNewUnit({ ...newUnit, nameEn: e.target.value })}
            required
          />
          <Input
            label={tx('adminCatalog.nameAr')}
            value={newUnit.nameAr}
            onChange={(e) => setNewUnit({ ...newUnit, nameAr: e.target.value })}
            dir="rtl"
            required
          />
          <Input
            label={tx('adminCatalog.unitCode')}
            value={newUnit.code}
            onChange={(e) => setNewUnit({ ...newUnit, code: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={tx('adminCatalog.symbolEn')}
              value={newUnit.symbolEn}
              onChange={(e) => setNewUnit({ ...newUnit, symbolEn: e.target.value })}
            />
            <Input
              label={tx('adminCatalog.symbolAr')}
              value={newUnit.symbolAr}
              onChange={(e) => setNewUnit({ ...newUnit, symbolAr: e.target.value })}
              dir="rtl"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setShowAddUnit(false)}>
              {tx('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" loading={createUnitMutation.isPending}>
              {tx('adminCatalog.createUnit')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

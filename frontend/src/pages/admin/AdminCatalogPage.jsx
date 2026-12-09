import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2, Package, Layers, Scale, ShoppingBag } from 'lucide-react'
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

export default function AdminCatalogPage() {
  const { language, t: tx } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()
  const [activeTab, setActiveTab] = useState('categories') // 'categories' | 'materials' | 'units' | 'products'

  // Modals state
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [showAddCategory, setShowAddCategory] = useState(false)
  const [newCat, setNewCat] = useState({ nameEn: '', nameAr: '', code: '', parentCategoryId: '' })

  const [showAddUnit, setShowAddUnit] = useState(false)
  const [newUnit, setNewUnit] = useState({ nameEn: '', nameAr: '', code: '', symbolEn: '', symbolAr: '' })

  const [showAddMaterial, setShowAddMaterial] = useState(false)
  const [newMat, setNewMat] = useState({ nameEn: '', nameAr: '', code: '', categoryId: '', defaultUnitId: '' })

  // Queries
  const { data: categories, isLoading: loadingCats } = useQuery({
    queryKey: ['admin', 'catalog', 'categories'],
    queryFn: catalogService.getCategories,
  })

  const { data: units, isLoading: loadingUnits } = useQuery({
    queryKey: ['admin', 'catalog', 'units'],
    queryFn: catalogService.getUnits,
  })

  const { data: materialsData, isLoading: loadingMats } = useQuery({
    queryKey: ['admin', 'catalog', 'materials'],
    queryFn: () => catalogService.getMaterials({ pageSize: 100 }),
  })

  const { data: productsData, isLoading: loadingProducts } = useQuery({
    queryKey: ['admin', 'catalog', 'products'],
    queryFn: () => adminService.getAdminProducts({ pageNumber: 1, pageSize: 100 }),
    enabled: activeTab === 'products',
  })

  // Category Mutations
  const createCategoryMutation = useMutation({
    mutationFn: (data) =>
      catalogService.createCategory({
        nameEn: data.nameEn.trim(),
        nameAr: data.nameAr.trim(),
        code: data.code?.trim() || null,
        parentCategoryId: data.parentCategoryId || null,
      }),
    onSuccess: () => {
      toast.success(isAr ? 'تم إنشاء التصنيف بنجاح' : 'Category created successfully')
      setShowAddCategory(false)
      setNewCat({ nameEn: '', nameAr: '', code: '', parentCategoryId: '' })
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'categories'] })
    },
    onError: (err) => toast.error(err?.message || (isAr ? 'فشل إنشاء التصنيف' : 'Failed to create category')),
  })

  const deleteCategoryMutation = useMutation({
    mutationFn: (id) => catalogService.deleteCategory(id),
    onSuccess: () => {
      toast.success(tx('adminCatalog.categoryDeleted'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'categories'] })
    },
    onError: (err) => toast.error(err?.problem?.detail || 'Failed to delete category'),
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
    onError: (err) => toast.error(err?.problem?.detail || 'Failed to create unit'),
  })

  const deleteUnitMutation = useMutation({
    mutationFn: (id) => catalogService.deleteUnit(id),
    onSuccess: () => {
      toast.success(tx('adminCatalog.unitDeleted'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'units'] })
    },
    onError: (err) => toast.error(err?.problem?.detail || 'Failed to delete unit'),
  })

  // Material Mutations
  const createMaterialMutation = useMutation({
    mutationFn: (data) => catalogService.createMaterial(data),
    onSuccess: () => {
      toast.success(tx('adminCatalog.materialCreated'))
      setShowAddMaterial(false)
      setNewMat({ nameEn: '', nameAr: '', code: '', categoryId: '', defaultUnitId: '' })
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'materials'] })
    },
    onError: (err) => toast.error(err?.problem?.detail || 'Failed to create material'),
  })

  const deleteMaterialMutation = useMutation({
    mutationFn: (id) => catalogService.deleteMaterial(id),
    onSuccess: () => {
      toast.success(tx('adminCatalog.materialDeleted'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'materials'] })
    },
    onError: (err) => toast.error(err?.problem?.detail || 'Failed to delete material'),
  })

  if (loadingCats || loadingUnits || loadingMats) return <PageSpinner />
  return (
    <div className="space-y-6">
      {/* Sub Tabs */}
      <div className="flex gap-2">
        <button
          onClick={() => setActiveTab('categories')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
            activeTab === 'categories'
              ? 'bg-[#06245B] text-white shadow-sm'
              : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#EAF4FF]'
          }`}
        >
          <Layers size={16} />
          Categories ({categories?.length || 0})
        </button>

        <button
          onClick={() => setActiveTab('materials')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
            activeTab === 'materials'
              ? 'bg-[#06245B] text-white shadow-sm'
              : 'bg-white border border-[#E2E8F0] text-[#64748B] hover:bg-[#EAF4FF]'
          }`}
        >
          <Package size={16} />
          Materials ({materialsData?.totalCount || materialsData?.items?.length || 0})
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
          Units of Measure ({units?.length || 0})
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
          {isAr ? 'المنتجات' : 'Products'} ({productsData?.totalCount ?? 0})
        </button>
      </div>

      {/* Tab: Categories */}
      {activeTab === 'categories' && (
        <Card noPadding>
          <div className="p-4 border-b border-[rgba(6,36,91,0.06)] flex items-center justify-between">
            <h3 className="font-semibold text-[#06245B]">{tx('adminCatalog.categories')}</h3>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus size={16} />}
              onClick={() => setShowAddCategory(true)}
            >
              Add Category
            </Button>
          </div>
          <div className="divide-y divide-[rgba(6,36,91,0.06)]">
            {categories?.map((cat) => (
              <div key={cat.id} className="divide-y divide-slate-100">
                <div className="p-4 flex items-center justify-between hover:bg-[#F8FAFC]">
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-sm text-[#06245B]">{cat.nameEn} · {cat.nameAr}</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#EAF4FF] text-[#0066FF]">
                        {isAr ? 'تصنيف رئيسي' : 'Root'}
                      </span>
                    </div>
                    <span className="text-xs font-mono text-[#64748B]">Code: {cat.code}</span>
                  </div>
                  <button
                    onClick={() => setDeleteTarget({ type: 'category', id: cat.id, name: isAr ? cat.nameAr || cat.nameEn : cat.nameEn || cat.nameAr })}
                    className="p-1.5 rounded-lg text-[#EF4444] hover:bg-red-50 transition-colors"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                {/* Subcategories */}
                {cat.subCategories?.map((sub) => (
                  <div key={sub.id} className="p-3 pl-8 pr-4 bg-slate-50/50 flex items-center justify-between hover:bg-slate-100/60">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-400">↳</span>
                        <p className="font-medium text-sm text-slate-800">{sub.nameEn} · {sub.nameAr}</p>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">
                          {isAr ? 'فرعي' : 'Sub'}
                        </span>
                      </div>
                      <span className="text-xs font-mono text-slate-500 pl-4">Code: {sub.code}</span>
                    </div>
                    <button
                      onClick={() => setDeleteTarget({ type: 'category', id: sub.id, name: isAr ? sub.nameAr || sub.nameEn : sub.nameEn || sub.nameAr })}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-100 transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Tab: Materials */}
      {activeTab === 'materials' && (
        <Card noPadding>
          <div className="p-4 border-b border-[rgba(6,36,91,0.06)] flex items-center justify-between">
            <h3 className="font-semibold text-[#06245B]">{tx('adminCatalog.materials')}</h3>
            <Button
              variant="primary"
              size="sm"
              icon={<Plus size={16} />}
              onClick={() => setShowAddMaterial(true)}
            >
              Add Material
            </Button>
          </div>
          <div className="divide-y divide-[rgba(6,36,91,0.06)]">
            {materialsData?.items?.map((mat) => (
              <div key={mat.id} className="p-4 flex items-center justify-between hover:bg-[#F8FAFC]">
                <div>
                  <p className="font-semibold text-sm text-[#06245B]">{mat.nameEn} · {mat.nameAr}</p>
                  <p className="text-xs text-[#64748B]">
                    Code: <span className="font-mono">{mat.code}</span> · Category: {mat.categoryNameEn || '—'}
                  </p>
                </div>
                <button
                  onClick={() => setDeleteTarget({ type: 'material', id: mat.id, name: isAr ? mat.nameAr || mat.nameEn : mat.nameEn || mat.nameAr })}
                  className="p-1.5 rounded-lg text-[#EF4444] hover:bg-red-50 transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}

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
              Add Unit
            </Button>
          </div>
          <div className="divide-y divide-[rgba(6,36,91,0.06)]">
            {units?.map((u) => (
              <div key={u.id} className="p-4 flex items-center justify-between hover:bg-[#F8FAFC]">
                <div>
                  <p className="font-semibold text-sm text-[#06245B]">{u.nameEn} ({u.symbolEn}) · {u.nameAr} ({u.symbolAr})</p>
                  <span className="text-xs font-mono text-[#64748B]">Code: {u.code}</span>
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
              {isAr ? 'جميع منتجات الكتالوج' : 'All Catalog Products'}
            </h3>
            <span className="text-xs text-[#64748B]">
              {isAr ? 'يشمل المنتجات غير النشطة والموردين غير المعتمدين' : 'Includes inactive products & unverified suppliers'}
            </span>
          </div>
          {loadingProducts ? (
            <div className="p-8 text-center text-[#64748B] text-sm">{isAr ? 'جارٍ التحميل…' : 'Loading…'}</div>
          ) : (
            <div className="divide-y divide-[rgba(6,36,91,0.06)]">
              {productsData?.items?.length === 0 && (
                <div className="p-8 text-center text-[#64748B] text-sm">
                  {isAr ? 'لا توجد منتجات بعد.' : 'No catalog products yet.'}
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
                          {isAr ? 'غير نشط' : 'Inactive'}
                        </span>
                      )}
                      {!p.isSupplierVerified && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                          {isAr ? 'مورد غير معتمد' : 'Unverified Supplier'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      {p.supplierCompanyName && <span>{p.supplierCompanyName} · </span>}
                      {p.categoryNameEn && <span>{p.categoryNameEn} · </span>}
                      {p.unitPrice != null
                        ? <span>{formatCurrency(p.unitPrice, isAr ? 'ar' : 'en', undefined, p.currency)} / {p.unit}</span>
                        : <span className="italic">{isAr ? 'بناءً على الطلب' : 'On request'}</span>}
                      {p.sku && <span className="font-mono ml-2">· SKU: {p.sku}</span>}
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
          if (deleteTarget.type === 'category') deleteCategoryMutation.mutate(deleteTarget.id)
          else if (deleteTarget.type === 'material') deleteMaterialMutation.mutate(deleteTarget.id)
          else if (deleteTarget.type === 'unit') deleteUnitMutation.mutate(deleteTarget.id)
          setDeleteTarget(null)
        }}
        title={
          deleteTarget?.type === 'category'
            ? (isAr ? 'تأكيد حذف القطاع الصناعي' : 'Confirm Category Deletion')
            : deleteTarget?.type === 'material'
            ? (isAr ? 'تأكيد حذف المادة الخام' : 'Confirm Material Deletion')
            : (isAr ? 'تأكيد حذف وحدة القياس' : 'Confirm Unit Deletion')
        }
        message={
          isAr
            ? `هل أنت متأكد من رغبتك في حذف "${deleteTarget?.name}" نهائياً من الكتالوج؟ لا يمكن التراجع عن هذا الإجراء.`
            : `Are you sure you want to permanently delete "${deleteTarget?.name}"? It will no longer appear in the industrial catalog.`
        }
        confirmLabel={isAr ? 'تأكيد الحذف' : 'Delete'}
        cancelLabel={isAr ? 'إلغاء' : 'Cancel'}
        variant="danger"
        loading={deleteCategoryMutation.isPending || deleteMaterialMutation.isPending || deleteUnitMutation.isPending}
      />

      {/* Add Category Modal */}
      <Modal open={showAddCategory} onClose={() => setShowAddCategory(false)} title={isAr ? 'إضافة تصنيف جديد' : 'Add Category'}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createCategoryMutation.mutate(newCat)
          }}
          className="space-y-4"
        >
          <Input
            label={isAr ? 'الاسم بالإنجليزية' : 'Name (English)'}
            value={newCat.nameEn}
            onChange={(e) => setNewCat({ ...newCat, nameEn: e.target.value })}
            placeholder="e.g. Cotton Fabrics"
            required
          />
          <Input
            label={isAr ? 'الاسم بالعربية' : 'Name (Arabic)'}
            value={newCat.nameAr}
            onChange={(e) => setNewCat({ ...newCat, nameAr: e.target.value })}
            placeholder="مثال: أقمشة قطنية"
            dir="rtl"
            required
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-[#1E293B]">
              {isAr ? 'التصنيف الرئيسي (اختياري)' : 'Parent Category (Optional)'}
            </label>
            <select
              value={newCat.parentCategoryId}
              onChange={(e) => setNewCat({ ...newCat, parentCategoryId: e.target.value })}
              className="h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#1E293B] bg-white focus:outline-none focus:ring-2 focus:ring-[#00D9F5]"
            >
              <option value="">{isAr ? '(بدون - تصنيف رئيسي)' : '(None - Root Category)'}</option>
              {categories?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameEn} ({c.nameAr})
                </option>
              ))}
            </select>
            <span className="text-xs text-[#64748B]">
              {isAr
                ? 'اختر تصنيفاً رئيسياً (مثل Textiles أو Food أو Metals) لجعل هذا التصنيف فرعياً تحته.'
                : 'Select an official root category to create this as a subcategory.'}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <Input
              label={isAr ? 'المعرّف التقني (Code) - اختياري' : 'Code Identifier (Optional)'}
              value={newCat.code}
              onChange={(e) => setNewCat({ ...newCat, code: e.target.value })}
              placeholder="e.g. COTTON_FABRICS"
            />
            <span className="text-xs text-[#64748B]">
              {isAr
                ? 'اختياري — يتم توليده تلقائياً وبشكل فريد من الاسم في حال تركه فارغاً.'
                : 'Optional — automatically generated as a safe unique identifier from the name if left empty.'}
            </span>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setShowAddCategory(false)}>
              {isAr ? 'إلغاء' : 'Cancel'}
            </Button>
            <Button variant="primary" type="submit" loading={createCategoryMutation.isPending}>
              {isAr ? 'إنشاء التصنيف' : 'Create Category'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Material Modal */}
      <Modal open={showAddMaterial} onClose={() => setShowAddMaterial(false)} title={tx('adminCatalog.addMaterial')}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMaterialMutation.mutate(newMat)
          }}
          className="space-y-4"
        >
          <Input
            label={tx('adminCatalog.nameEn')}
            value={newMat.nameEn}
            onChange={(e) => setNewMat({ ...newMat, nameEn: e.target.value })}
            required
          />
          <Input
            label={tx('adminCatalog.nameAr')}
            value={newMat.nameAr}
            onChange={(e) => setNewMat({ ...newMat, nameAr: e.target.value })}
            dir="rtl"
            required
          />
          <Input
            label={tx('adminCatalog.code')}
            value={newMat.code}
            onChange={(e) => setNewMat({ ...newMat, code: e.target.value })}
            required
          />
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-[#1E293B]">{tx('adminCatalog.category')}</label>
            <select
              value={newMat.categoryId}
              onChange={(e) => setNewMat({ ...newMat, categoryId: e.target.value })}
              className="h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#1E293B] bg-white focus:outline-none focus:ring-2 focus:ring-[#00D9F5]"
              required
            >
              <option value="">{tx('adminCatalog.selectCategory')}</option>
              {categories?.map((c) => (
                <option key={c.id} value={c.id}>{c.nameEn}</option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium text-[#1E293B]">{tx('adminCatalog.defaultUnit')} *</label>
            <select
              value={newMat.defaultUnitId}
              onChange={(e) => setNewMat({ ...newMat, defaultUnitId: e.target.value })}
              className="h-10 px-3 rounded-lg border border-[#E2E8F0] text-sm text-[#1E293B] bg-white focus:outline-none focus:ring-2 focus:ring-[#00D9F5]"
              required
            >
              <option value="">{tx('adminCatalog.selectUnit')}</option>
              {units?.map((u) => (
                <option key={u.id} value={u.id}>{u.nameEn} ({u.symbolEn})</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setShowAddMaterial(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={createMaterialMutation.isPending}>
              Create Material
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Unit Modal */}
      <Modal open={showAddUnit} onClose={() => setShowAddUnit(false)} title={tx('adminCatalog.addUnit')}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createUnitMutation.mutate(newUnit)
          }}
          className="space-y-4"
        >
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
            label="Code (e.g. KG, TON, M3)"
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
              Cancel
            </Button>
            <Button variant="primary" type="submit" loading={createUnitMutation.isPending}>
              Create Unit
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

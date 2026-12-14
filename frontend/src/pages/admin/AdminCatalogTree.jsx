import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Download, Plus, Pencil, Archive, ArchiveRestore, Trash2, Layers } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { catalogService } from '../../shared/api/services/catalogService'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatQuantity, formatDate } from '../../utils/format'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Modal, { ConfirmModal } from '../../components/ui/Modal'
import ClosedSectorDemand from './ClosedSectorDemand'
import DemoFillButton from '../../components/common/DemoAutofill'

const nameOf = (n, isAr) => (isAr ? n.nameAr || n.nameEn : n.nameEn || n.nameAr)
const iconBtn = 'inline-flex items-center gap-1 px-2 h-8 rounded-lg border border-slate-200 text-xs text-[#06245B] hover:bg-[#EAF4FF] disabled:opacity-50'

/**
 * Round two D: ONE tree for the admin. Sector rows (root categories) carry the gate (open/close with the confirm dialog,
 * waiting demand, CSV, read-only spec template); under each sector sit its categories with add / rename / archive.
 * Nothing that history refers to is deleted: the backend refuses (with a code) and the admin archives instead.
 */
export default function AdminCatalogTree() {
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()
  const formatNumber = (v) => formatQuantity(v, language)

  const [showArchived, setShowArchived] = useState(false)
  const [expanded, setExpanded] = useState({})
  const [confirming, setConfirming] = useState(null) // { sector, open }
  const [nameForm, setNameForm] = useState(null) // { mode: 'sector' | 'child' | 'rename', parent?, node?, nameAr, nameEn }
  const [archiveTarget, setArchiveTarget] = useState(null)
  const [deleteTarget, setDeleteTarget] = useState(null)

  const sectorsQuery = useQuery({ queryKey: ['admin', 'sectors'], queryFn: () => adminService.getSectors(true) })
  const treeQuery = useQuery({ queryKey: ['admin', 'catalog', 'categories'], queryFn: catalogService.getAdminCategories })
  const templatesQuery = useQuery({ queryKey: ['admin', 'sectors', 'templates'], queryFn: adminService.getSpecTemplates })

  const childrenOf = useMemo(() => {
    const map = {}
    for (const root of treeQuery.data || []) map[root.id] = root.subCategories || []
    return map
  }, [treeQuery.data])
  const templateOf = (id) => (templatesQuery.data || []).find((x) => x.sectorId === id)

  const sectors = (sectorsQuery.data || []).filter((s) => showArchived || !s.isArchived)

  const previewId = confirming?.open ? confirming.sector.id : null
  const { data: preview } = useQuery({
    queryKey: ['admin', 'sectors', 'preview', previewId],
    queryFn: () => adminService.getSectorOpenPreview(previewId),
    enabled: !!previewId,
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin', 'sectors'] })
    queryClient.invalidateQueries({ queryKey: ['admin', 'catalog', 'categories'] })
    queryClient.invalidateQueries({ queryKey: ['catalog'] })
  }
  const fail = (err) => toast.error(err?.message || t('adminTree.error'))

  const gate = useMutation({
    mutationFn: ({ id, isOpen }) => adminService.setSectorOpen(id, isOpen),
    onSuccess: (_row, { isOpen }) => {
      toast.success(t(isOpen ? 'admin.sectors.opened' : 'admin.sectors.closed'))
      refresh()
      setConfirming(null)
    },
    onError: () => {
      toast.error(t('admin.sectors.error'))
      setConfirming(null)
    },
  })

  const save = useMutation({
    mutationFn: (f) => {
      const names = { nameAr: f.nameAr.trim(), nameEn: f.nameEn.trim() }
      if (f.mode === 'rename') return catalogService.renameCategory(f.node.id, names)
      return catalogService.createCategory({ ...names, code: null, parentCategoryId: f.mode === 'child' ? f.parent.id : null })
    },
    onSuccess: (_r, f) => {
      toast.success(t(f.mode === 'rename' ? 'adminTree.renamed' : f.mode === 'sector' ? 'adminTree.sectorCreated' : 'adminTree.categoryCreated'))
      if (f.mode === 'child') setExpanded((e) => ({ ...e, [f.rootId]: true }))
      setNameForm(null)
      refresh()
    },
    onError: fail,
  })

  const setArchived = useMutation({
    mutationFn: ({ node, archived }) => (archived ? catalogService.archiveCategory(node.id) : catalogService.unarchiveCategory(node.id)),
    onSuccess: (_r, { archived }) => {
      toast.success(t(archived ? 'adminTree.archivedDone' : 'adminTree.restored'))
      setArchiveTarget(null)
      refresh()
    },
    onError: (err) => { setArchiveTarget(null); fail(err) },
  })

  const remove = useMutation({
    mutationFn: (node) => catalogService.deleteCategory(node.id),
    onSuccess: () => { toast.success(t('adminTree.deleted')); setDeleteTarget(null); refresh() },
    onError: (err) => { setDeleteTarget(null); fail(err) },
  })

  const exportCsv = async (sector) => {
    try {
      const blob = await adminService.getWaitingCompaniesCsv(sector.id)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `waiting-${sector.code}.csv`
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error(t('admin.sectors.exportError'))
    }
  }

  const submitName = (e) => {
    e.preventDefault()
    if (!nameForm.nameAr.trim() || !nameForm.nameEn.trim()) return toast.error(t('adminTree.nameRequired'))
    save.mutate(nameForm)
  }

  // One category row (any depth). Actions: add under it, rename, archive / restore, delete (the backend refuses when it is in use).
  const renderNode = (node, rootId, depth) => (
    <li key={node.id} className={node.isArchived ? 'opacity-60' : ''}>
      <div className="flex flex-wrap items-center gap-2 py-2 pe-2 border-t border-slate-100" style={{ paddingInlineStart: `${depth * 1.25}rem` }}>
        <span className="text-slate-400" aria-hidden="true">{depth > 0 ? '↳' : '•'}</span>
        <span className="text-sm font-medium text-slate-800 min-w-0 break-words">{nameOf(node, isAr)}</span>
        <span className="text-[11px] font-mono text-[#64748B]">{node.code}</span>
        {node.isArchived && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">{t('adminTree.archived')}</span>}
        <span className="flex flex-wrap gap-1 ms-auto">
          {!node.isArchived && (
            <>
              <button type="button" className={iconBtn} onClick={() => setNameForm({ mode: 'child', parent: node, rootId, nameAr: '', nameEn: '' })} aria-label={`${t('adminTree.addCategory')} · ${nameOf(node, isAr)}`}>
                <Plus size={13} /> {t('adminTree.addCategory')}
              </button>
              <button type="button" className={iconBtn} onClick={() => setNameForm({ mode: 'rename', node, rootId, nameAr: node.nameAr, nameEn: node.nameEn })} aria-label={`${t('adminTree.rename')} · ${nameOf(node, isAr)}`}>
                <Pencil size={13} /> {t('adminTree.rename')}
              </button>
              <button type="button" className={iconBtn} onClick={() => setArchiveTarget(node)} aria-label={`${t('adminTree.archive')} · ${nameOf(node, isAr)}`}>
                <Archive size={13} /> {t('adminTree.archive')}
              </button>
            </>
          )}
          {node.isArchived && (
            <button type="button" className={iconBtn} onClick={() => setArchived.mutate({ node, archived: false })} aria-label={`${t('adminTree.unarchive')} · ${nameOf(node, isAr)}`}>
              <ArchiveRestore size={13} /> {t('adminTree.unarchive')}
            </button>
          )}
          <button type="button" className={`${iconBtn} text-red-600`} onClick={() => setDeleteTarget(node)} aria-label={`${t('adminTree.delete')} · ${nameOf(node, isAr)}`}>
            <Trash2 size={13} />
          </button>
        </span>
      </div>
      {(node.subCategories || []).filter((c) => showArchived || !c.isArchived).length > 0 && (
        <ul>{node.subCategories.filter((c) => showArchived || !c.isArchived).map((c) => renderNode(c, rootId, depth + 1))}</ul>
      )}
    </li>
  )

  const renderSector = (s) => {
    const isExpanded = !!expanded[s.id]
    const kids = (childrenOf[s.id] || []).filter((c) => showArchived || !c.isArchived)
    const template = templateOf(s.id)
    const name = nameOf(s, isAr)
    const stat = (id, content) => (
      <span className="text-xs text-[#64748B]" data-testid={`${id}-${s.code}`}>{content}</span>
    )
    return (
      <div key={s.id} className={`bg-white rounded-xl border border-slate-200 ${s.isArchived ? 'opacity-70' : ''}`} data-testid={`sector-${s.code}`}>
        <div className="p-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((e) => ({ ...e, [s.id]: !isExpanded }))}
            aria-expanded={isExpanded}
            aria-label={t(isExpanded ? 'adminTree.collapse' : 'adminTree.expand', { name })}
            className="p-1 rounded-lg hover:bg-[#EAF4FF] text-[#06245B]"
          >
            {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} className="rtl:rotate-180" />}
          </button>
          <span className="font-semibold text-[#06245B]">{name}</span>
          <span className={`inline-block px-2 py-0.5 rounded-md text-xs font-semibold ${s.isOpen ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
            {t(s.isOpen ? 'admin.sectors.open' : 'admin.sectors.closedState')}
          </span>
          {s.isArchived && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-600">{t('adminTree.archived')}</span>}

          <span className="ms-auto flex flex-wrap items-center gap-2">
            {confirming?.sector.id === s.id ? (
              <span className="inline-flex flex-wrap items-center gap-2">
                <span className="text-xs text-[#64748B] max-w-[18rem] text-start" data-testid="confirm-text">
                  {t(confirming.open ? 'admin.sectors.confirmOpen' : 'admin.sectors.confirmClose')}
                  {confirming.open && (
                    <span className="block mt-1 font-semibold text-[#06245B]" data-testid="open-preview">
                      {preview
                        ? t('admin.sectors.confirmOpenCount', {
                            companies: formatNumber(preview.companiesToNotify),
                            buyers: formatNumber(preview.buyersToNotify),
                            suppliers: formatNumber(preview.suppliersToNotify),
                            rfqs: formatNumber(preview.waitingRfqs),
                            products: formatNumber(preview.waitingProducts),
                          })
                        : t('admin.sectors.previewLoading')}
                    </span>
                  )}
                </span>
                <button type="button" disabled={gate.isPending || (confirming.open && !preview)} onClick={() => gate.mutate({ id: s.id, isOpen: confirming.open })} className="px-3 h-8 rounded-lg bg-[#1266D6] text-white text-xs font-semibold disabled:opacity-60">
                  {t('admin.sectors.confirm')}
                </button>
                <button type="button" onClick={() => setConfirming(null)} className="px-3 h-8 rounded-lg border border-slate-200 text-xs">
                  {t('admin.sectors.cancel')}
                </button>
              </span>
            ) : (
              !s.isArchived && (
                <>
                  {!s.isOpen && (
                    <button type="button" onClick={() => exportCsv(s)} title={t('admin.sectors.exportHint')} data-testid={`export-csv-${s.code}`} className={iconBtn}>
                      <Download size={14} /> {t('admin.sectors.exportCsv')}
                    </button>
                  )}
                  <button type="button" onClick={() => setConfirming({ sector: s, open: !s.isOpen })} className="px-3 h-8 rounded-lg border border-slate-200 text-xs font-semibold text-[#06245B] hover:bg-[#EAF4FF]">
                    {t(s.isOpen ? 'admin.sectors.close' : 'admin.sectors.openAction')}
                  </button>
                </>
              )
            )}
          </span>
        </div>

        {/* Always visible: what is waiting (closed sector) and the usual counts, so the open/close decision is informed */}
        <div className="px-3 pb-3 flex flex-wrap gap-x-4 gap-y-1">
          <span className="text-xs text-[#64748B]">{t('admin.sectors.rfqs')}: <b dir="ltr">{formatNumber(s.rfqCount)}</b></span>
          <span className="text-xs text-[#64748B]">{t('admin.sectors.buyers')}: <b dir="ltr">{formatNumber(s.distinctBuyers)}</b></span>
          <span className="text-xs text-[#64748B]">{t('admin.sectors.products')}: <b dir="ltr">{formatNumber(s.activeProducts)}</b></span>
          {!s.isOpen && !s.isArchived && s.waiting && (
            <>
              {stat('waiting-buyers', <>{t('admin.sectors.waitingBuyers')}: <b dir="ltr">{formatNumber(s.waiting.buyers)} ({formatNumber(s.waiting.buyersConsented)})</b></>)}
              {stat('waiting-suppliers', <>{t('admin.sectors.waitingSuppliers')}: <b dir="ltr">{formatNumber(s.waiting.suppliers)} ({formatNumber(s.waiting.suppliersConsented)})</b></>)}
            </>
          )}
          {!s.isOpen && !s.isArchived && s.demand && (
            <>
              {stat('waiting-rfqs', <>{t('admin.sectors.waitingRfqs')}: <b dir="ltr">{formatNumber(s.demand.waitingRfqs)}</b>
                <span> ≈ {formatNumber(s.demand.roughValue)}{s.demand.rfqsWithoutBudget > 0 && ` · ${t('admin.sectors.noBudget', { n: formatNumber(s.demand.rfqsWithoutBudget) })}`}</span></>)}
              {stat('waiting-products', <>{t('admin.sectors.waitingProducts')}: <b dir="ltr">{formatNumber(s.demand.waitingProducts)}</b></>)}
            </>
          )}
        </div>

        {isExpanded && (
          <div className="border-t border-slate-100 p-3 space-y-3" data-testid={`sector-details-${s.code}`}>
            {s.lastChange && (
              <p className="text-[11px] text-[#64748B]" data-testid={`last-change-${s.code}`}>
                {t(s.lastChange.isOpen ? 'admin.sectors.lastOpened' : 'admin.sectors.lastClosed', { who: s.lastChange.byEmail || '—', date: formatDate(s.lastChange.atUtc, language) })}
              </p>
            )}

            <div data-testid={`template-${s.code}`}>
              <p className="text-xs font-semibold text-[#06245B]">{t('adminTree.template')}</p>
              {template && template.fields?.length > 0 ? (
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {template.fields.map((f) => (
                    <li key={f.key} className="text-[11px] px-2 py-0.5 rounded-full bg-[#EAF4FF] text-[#06245B]">
                      {isAr ? f.labelAr : f.labelEn}{f.required ? ` · ${t('adminTree.required')}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-[#64748B] mt-1">{t('adminTree.templateNone')}</p>
              )}
              <p className="text-[11px] text-[#64748B] mt-1">{t('adminTree.templateReadonly')}</p>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#06245B]">{t('adminCatalog.categories')}</p>
                <span className="flex flex-wrap gap-1">
                  {!s.isArchived && (
                    <button type="button" className={iconBtn} onClick={() => setNameForm({ mode: 'child', parent: s, rootId: s.id, nameAr: '', nameEn: '' })} aria-label={`${t('adminTree.addCategory')} · ${name}`}>
                      <Plus size={13} /> {t('adminTree.addCategory')}
                    </button>
                  )}
                  {!s.isArchived && (
                    <button type="button" className={iconBtn} onClick={() => setNameForm({ mode: 'rename', node: s, rootId: s.id, nameAr: s.nameAr, nameEn: s.nameEn })} aria-label={`${t('adminTree.rename')} · ${name}`}>
                      <Pencil size={13} /> {t('adminTree.rename')}
                    </button>
                  )}
                  {!s.isArchived && (
                    <button type="button" className={iconBtn} disabled={s.isOpen} title={s.isOpen ? t('adminTree.archiveSectorClosed') : undefined} onClick={() => setArchiveTarget(s)} aria-label={`${t('adminTree.archive')} · ${name}`}>
                      <Archive size={13} /> {t('adminTree.archive')}
                    </button>
                  )}
                  {s.isArchived && (
                    <button type="button" className={iconBtn} onClick={() => setArchived.mutate({ node: s, archived: false })} aria-label={`${t('adminTree.unarchive')} · ${name}`}>
                      <ArchiveRestore size={13} /> {t('adminTree.unarchive')}
                    </button>
                  )}
                  <button type="button" className={`${iconBtn} text-red-600`} onClick={() => setDeleteTarget(s)} aria-label={`${t('adminTree.delete')} · ${name}`}>
                    <Trash2 size={13} />
                  </button>
                </span>
              </div>
              {kids.length === 0 ? (
                <p className="text-xs text-[#64748B] mt-2">{t('adminTree.noCategories')}</p>
              ) : (
                <ul className="mt-1">{kids.map((c) => renderNode(c, s.id, 0))}</ul>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  const loading = sectorsQuery.isLoading || treeQuery.isLoading

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-[#06245B] flex items-center gap-2"><Layers size={18} /> {t('adminTree.title')}</h2>
          <p className="text-sm text-[#64748B]">{t('adminTree.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-[#06245B]">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            {t('adminTree.showArchived')}
          </label>
          <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setNameForm({ mode: 'sector', nameAr: '', nameEn: '' })}>
            {t('adminTree.addSector')}
          </Button>
        </div>
      </div>

      {loading && <p className="text-sm text-[#64748B]">{t('common.loading')}</p>}
      {(sectorsQuery.isError || treeQuery.isError) && <p className="text-sm text-red-600">{t('adminTree.loadError')}</p>}
      {!loading && sectors.length === 0 && !sectorsQuery.isError && <p className="text-sm text-[#64748B]">{t('adminTree.noSectors')}</p>}

      <div className="space-y-3">{sectors.map(renderSector)}</div>

      <p className="text-xs text-[#64748B]">{t('admin.sectors.waitingHint')}</p>
      <p className="text-xs text-[#64748B]">{t('admin.sectors.valueHint')}</p>
      <p className="text-xs text-[#64748B]">{t('admin.sectors.note')}</p>
      <ClosedSectorDemand sectors={sectorsQuery.data || []} />

      <Modal
        open={!!nameForm}
        onClose={() => setNameForm(null)}
        title={
          nameForm?.mode === 'rename' ? t('adminTree.renameTitle', { name: nameOf(nameForm.node, isAr) })
            : nameForm?.mode === 'child' ? t('adminTree.addUnder', { name: nameOf(nameForm.parent, isAr) })
              : t('adminTree.addSector')
        }
      >
        {nameForm && (
          <form onSubmit={submitName} className="space-y-4">
            <DemoFillButton />
            <Input label={t('adminCatalog.nameEnglish')} value={nameForm.nameEn} onChange={(e) => setNameForm({ ...nameForm, nameEn: e.target.value })} required />
            <Input label={t('adminCatalog.nameArabic')} value={nameForm.nameAr} onChange={(e) => setNameForm({ ...nameForm, nameAr: e.target.value })} dir="rtl" required />
            {nameForm.mode === 'sector' && <p className="text-xs text-[#64748B]">{t('adminTree.addSectorHint')}</p>}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="outline" type="button" onClick={() => setNameForm(null)}>{t('common.cancel')}</Button>
              <Button variant="primary" type="submit" loading={save.isPending}>{t('adminTree.save')}</Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={!!archiveTarget}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => setArchived.mutate({ node: archiveTarget, archived: true })}
        title={t('adminTree.archiveTitle', { name: archiveTarget ? nameOf(archiveTarget, isAr) : '' })}
        message={t('adminTree.archiveMessage')}
        confirmLabel={t('adminTree.archive')}
        cancelLabel={t('common.cancel')}
        variant="primary"
        loading={setArchived.isPending}
      />
      <ConfirmModal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => remove.mutate(deleteTarget)}
        title={t('adminTree.deleteTitle', { name: deleteTarget ? nameOf(deleteTarget, isAr) : '' })}
        message={t('adminTree.deleteMessage')}
        confirmLabel={t('adminTree.delete')}
        cancelLabel={t('common.cancel')}
        variant="danger"
        loading={remove.isPending}
      />
    </div>
  )
}

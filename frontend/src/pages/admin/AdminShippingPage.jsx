import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Truck, Phone, Mail, Trash2 } from 'lucide-react'
import { adminService } from '../../shared/api/services/adminService'
import { useTranslation } from '../../hooks/useTranslation'
import Card from '../../components/ui/Card'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Modal, { ConfirmModal } from '../../components/ui/Modal'
import Badge from '../../components/ui/Badge'
import { PageSpinner } from '../../components/ui/Spinner'
import EmptyState from '../../components/ui/EmptyState'
import { useToast } from '../../hooks/useToast'
import DemoFillButton from '../../components/common/DemoAutofill'

export default function AdminShippingPage() {
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const toast = useToast()
  const queryClient = useQueryClient()
  const [providerToDelete, setProviderToDelete] = useState(null)
  const [showAddModal, setShowAddModal] = useState(false)
  const [newProvider, setNewProvider] = useState({
    name: '',
    contactPerson: '',
    phone: '',
    email: '',
    supportedGovernorates: '',
  })

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'shipping-providers'],
    queryFn: () => adminService.getShippingProviders(),
  })

  const createMutation = useMutation({
    mutationFn: (payload) => adminService.createShippingProvider(payload),
    onSuccess: () => {
      toast.success(t('adminShipping.registered'))
      setShowAddModal(false)
      setNewProvider({ name: '', contactPerson: '', phone: '', email: '', supportedGovernorates: '' })
      queryClient.invalidateQueries({ queryKey: ['admin', 'shipping-providers'] })
    },
    onError: (err) => toast.error(err?.problem?.detail || t('adminShipping.createFailed')),
  })

  const activateMutation = useMutation({
    mutationFn: (id) => adminService.activateShippingProvider(id),
    onSuccess: () => {
      toast.success(t('adminShipping.activated'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'shipping-providers'] })
    },
  })

  const deactivateMutation = useMutation({
    mutationFn: (id) => adminService.deactivateShippingProvider(id),
    onSuccess: () => {
      toast.success(t('adminShipping.deactivated'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'shipping-providers'] })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id) => adminService.deleteShippingProvider(id),
    onSuccess: () => {
      toast.success(t('adminShipping.removed'))
      queryClient.invalidateQueries({ queryKey: ['admin', 'shipping-providers'] })
    },
  })

  if (isLoading) return <PageSpinner />

  const providers = data?.items ?? []

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#06245B]">{t('adminShipping.title')}</h2>
          <p className="text-xs text-[#64748B]">{t('adminShipping.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={16} />}
            onClick={() => setShowAddModal(true)}
          >
            {t('adminShipping.addProvider')}
          </Button>
        </div>
      </div>

      {providers.length === 0 ? (
        <EmptyState
          icon={Truck}
          title={t('adminShipping.emptyTitle')}
          description={t('adminShipping.emptyDescription')}
          action={
            <Button variant="primary" onClick={() => setShowAddModal(true)}>
              {t('adminShipping.addFirst')}
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {providers.map((p) => (
            <Card key={p.id}>
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#EAF4FF] flex items-center justify-center text-[#1266D6]">
                    <Truck size={20} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-base text-[#06245B]">{p.name}</h3>
                    <p className="text-xs text-[#64748B]">{p.contactPerson || t('adminShipping.teamFallback')}</p>
                  </div>
                </div>
                <Badge variant={p.isActive ? 'success' : 'gray'} dot>
                  {p.isActive ? 'Active' : 'Inactive'}
                </Badge>
              </div>

              <div className="space-y-1.5 text-xs text-[#64748B] mt-4 pt-3 border-t border-[rgba(6,36,91,0.06)]">
                {p.phone && (
                  <div className="flex items-center gap-2">
                    <Phone size={13} className="text-[#94A3B8]" />
                    <span>{p.phone}</span>
                  </div>
                )}
                {p.email && (
                  <div className="flex items-center gap-2">
                    <Mail size={13} className="text-[#94A3B8]" />
                    <span>{p.email}</span>
                  </div>
                )}
                {p.supportedGovernorates && (
                  <div className="text-[11px] text-[#64748B] truncate mt-1">
                    Coverage: {p.supportedGovernorates}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-[rgba(6,36,91,0.06)]">
                {p.isActive ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deactivateMutation.mutate(p.id)}
                  >
                    {t('adminShipping.deactivate')}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => activateMutation.mutate(p.id)}
                  >
                    {t('adminShipping.activate')}
                  </Button>
                )}
                <button
                  onClick={() => setProviderToDelete(p)}
                  className="p-2 text-[#EF4444] hover:bg-red-50 rounded-lg transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Remove Provider Confirmation Modal */}
      <ConfirmModal
        open={!!providerToDelete}
        onClose={() => setProviderToDelete(null)}
        onConfirm={() => {
          if (providerToDelete) deleteMutation.mutate(providerToDelete.id)
          setProviderToDelete(null)
        }}
        title={t('adminShipping.confirmProviderRemoval')}
        message={
          t('adminShipping.areYouSureYou', { name: providerToDelete?.name })
        }
        confirmLabel={t('adminShipping.removeProvider')}
        cancelLabel={t('common.cancel')}
        variant="danger"
        loading={deleteMutation.isPending}
      />

      {/* Add Provider Modal */}
      <Modal open={showAddModal} onClose={() => setShowAddModal(false)} title={t('adminShipping.addTitle')}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            createMutation.mutate(newProvider)
          }}
          className="space-y-4"
        >
          <DemoFillButton />
          <Input
            label={t('adminShipping.providerName')}
            placeholder={t('adminShipping.providerNamePlaceholder')}
            value={newProvider.name}
            onChange={(e) => setNewProvider({ ...newProvider, name: e.target.value })}
            required
          />
          <Input
            label={t('adminShipping.contactPerson')}
            placeholder={t('adminShipping.contactPersonPlaceholder')}
            value={newProvider.contactPerson}
            onChange={(e) => setNewProvider({ ...newProvider, contactPerson: e.target.value })}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label={t('adminShipping.phone')}
              placeholder="+20 1..."
              value={newProvider.phone}
              onChange={(e) => setNewProvider({ ...newProvider, phone: e.target.value })}
              required
            />
            <Input
              label={t('adminShipping.email')}
              type="email"
              placeholder={t('adminShipping.emailPlaceholder')}
              value={newProvider.email}
              onChange={(e) => setNewProvider({ ...newProvider, email: e.target.value })}
              required
            />
          </div>
          <Input
            label={t('adminShipping.governorates')}
            placeholder={t('adminShipping.governoratesPlaceholder')}
            value={newProvider.supportedGovernorates}
            onChange={(e) => setNewProvider({ ...newProvider, supportedGovernorates: e.target.value })}
          />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" type="button" onClick={() => setShowAddModal(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" type="submit" loading={createMutation.isPending}>
              {t('adminShipping.addProvider')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

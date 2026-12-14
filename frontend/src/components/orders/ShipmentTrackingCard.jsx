import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Truck, MapPin, Image as ImageIcon, CheckCircle, Info } from 'lucide-react'
import { dealService } from '../../shared/api/services/dealService'
import { translateErrorCodes } from '../../shared/api/axios'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { formatDateTime } from '../../utils/format'
import Card, { CardHeader } from '../ui/Card'
import Button from '../ui/Button'
import Badge from '../ui/Badge'
import Input from '../ui/Input'
import Modal from '../ui/Modal'
import DemoFillButton from '../common/DemoAutofill'

const STATUS_VARIANT = {
  Preparing: 'navy', OutForDelivery: 'info', InTransit: 'info', Delayed: 'warning',
  Delivered: 'success', Failed: 'error', Returned: 'error', Legacy: 'navy',
}
const ACCEPT = 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf'
const EMPTY_OUT = { driverName: '', driverPhone: '', vehiclePlate: '', eta: '', note: '', liveLocationUrl: '', photo: null }

/** `datetime-local` value (local time) → ISO string the API reads. */
export function localInputToIso(value) {
  if (!value) return ''
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toISOString()
}

/**
 * One timeline per shipment, built from the API's events: the UI never knows which provider or source is behind it.
 * Driver details and the live link arrive only when the API allows them (`driverDetailsVisible`).
 */
export default function ShipmentTrackingCard({ dealId, onChanged, onConfirmReceipt }) {
  const { t, language, isRtl } = useTranslation()
  const toast = useToast()
  const queryClient = useQueryClient()
  const [outFor, setOutFor] = useState(null)
  const [out, setOut] = useState(EMPTY_OUT)
  const [formError, setFormError] = useState(null)
  const [link, setLink] = useState('')

  const query = useQuery({
    queryKey: ['deals', dealId, 'tracking'],
    queryFn: () => dealService.getTracking(dealId),
    enabled: Boolean(dealId),
  })
  const data = query.data

  const errorText = (err) => translateErrorCodes(err?.problem, language) || err?.message || t('order.toast.actionFailed')

  const afterChange = async (message) => {
    toast.success(message)
    await queryClient.invalidateQueries({ queryKey: ['deals', dealId] })
    onChanged?.()
  }

  const openMutation = useMutation({
    mutationFn: () => dealService.openShipment(dealId),
    onSuccess: () => afterChange(t('shipTrack.opened')),
    onError: (err) => toast.error(errorText(err)),
  })

  const updateMutation = useMutation({
    mutationFn: ({ shipmentId, payload }) => dealService.updateShipment(shipmentId, payload),
    onSuccess: async () => {
      setOutFor(null)
      setOut(EMPTY_OUT)
      setLink('')
      setFormError(null)
      await afterChange(t('shipTrack.toast.updated'))
    },
    onError: (err) => {
      const message = errorText(err)
      if (outFor) setFormError(message)
      else toast.error(message)
    },
  })

  const viewPhoto = async (shipmentId, eventId) => {
    try {
      const blob = await dealService.downloadShipmentPhoto(shipmentId, eventId)
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      toast.error(errorText(err))
    }
  }

  if (!data || (data.shipments.length === 0 && !data.canOpen)) return null

  const submitOut = (e) => {
    e.preventDefault()
    setFormError(null)
    const eta = localInputToIso(out.eta)
    if (!out.driverName.trim() || !out.driverPhone.trim() || !out.vehiclePlate.trim() || !eta) {
      return setFormError(t('shipment.driverRequired'))
    }
    updateMutation.mutate({
      shipmentId: outFor.id,
      payload: {
        status: 'OutForDelivery', note: out.note.trim(), eta, driverName: out.driverName.trim(),
        driverPhone: out.driverPhone.trim(), vehiclePlate: out.vehiclePlate.trim(),
        liveLocationUrl: out.liveLocationUrl.trim(), photo: out.photo,
      },
    })
  }

  const tap = (shipment, status) => {
    if (status === 'OutForDelivery') {
      setOut({ ...EMPTY_OUT, liveLocationUrl: '' })
      setFormError(null)
      return setOutFor(shipment)
    }
    updateMutation.mutate({ shipmentId: shipment.id, payload: { status } })
  }

  return (
    <Card>
      <CardHeader title={t('shipTrack.title')} />
      <div className="space-y-4" dir={isRtl ? 'rtl' : 'ltr'}>
        <p className="text-xs text-[#64748B] flex items-start gap-1.5">
          <Info size={14} className="shrink-0 mt-0.5" />
          {t('shipTrack.info')}
        </p>

        {data.shipments.length === 0 && <p className="text-sm text-[#64748B]">{t('shipTrack.empty')}</p>}

        {data.canOpen && (
          <Button size="sm" icon={<Truck size={14} />} loading={openMutation.isPending} onClick={() => openMutation.mutate()}>
            {t('shipTrack.open')}
          </Button>
        )}

        {data.shipments.map((s) => (
          <section key={s.id} className="p-3 rounded-lg border border-[#E2E8F0] space-y-3" aria-label={t('shipTrack.number', { number: s.shipmentNumber })}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-sm" dir="ltr">{s.shipmentNumber}</span>
              <Badge variant={STATUS_VARIANT[s.status] ?? 'navy'}>{t(`shipTrack.status.${s.status}`)}</Badge>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              {s.eta && (
                <div>
                  <dt className="text-xs text-[#64748B]">{t('shipTrack.eta')}</dt>
                  <dd dir="ltr">{formatDateTime(s.eta, language)}</dd>
                </div>
              )}
              {s.lastUpdateAt && (
                <div>
                  <dt className="text-xs text-[#64748B]">{t('shipTrack.lastUpdate')}</dt>
                  <dd dir="ltr">{formatDateTime(s.lastUpdateAt, language)}</dd>
                </div>
              )}
              {s.driverDetailsVisible && s.driverName && (
                <div>
                  <dt className="text-xs text-[#64748B]">{t('shipTrack.driver')}</dt>
                  {/* P2 T-12: one value per line; phone and plate isolated so RTL never glues them together. */}
                  <dd className="space-y-0.5">
                    <div><bdi>{s.driverName}</bdi></div>
                    {s.driverPhone && <div className="text-[#475569]">{t('shipTrack.driverPhone')}: <bdi dir="ltr">{s.driverPhone}</bdi></div>}
                    {s.vehiclePlate && <div className="text-[#475569]">{t('shipTrack.vehiclePlate')}: <bdi dir="ltr">{s.vehiclePlate}</bdi></div>}
                  </dd>
                </div>
              )}
            </dl>

            {!s.driverDetailsVisible && <p className="text-xs text-[#64748B]">{t('shipTrack.hidden')}</p>}

            {s.driverDetailsVisible && s.liveLocationUrl && (
              <a href={s.liveLocationUrl} target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1266D6] hover:underline">
                <MapPin size={16} />
                {t('shipTrack.liveLink.see')}
              </a>
            )}

            <ol className="space-y-2 border-s-2 border-[#E2E8F0] ps-4" aria-label={t('shipTrack.timeline')}>
              {s.timeline.map((e, i) => (
                <li key={e.id === '00000000-0000-0000-0000-000000000000' ? `legacy-${i}` : e.id} className="text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{t(`shipTrack.status.${e.status}`)}</span>
                    <span className="text-xs text-[#64748B]" dir="ltr">{formatDateTime(e.timestamp, language)}</span>
                    {e.hasPhoto && (
                      <button type="button" className="text-xs text-[#1266D6] inline-flex items-center gap-1 hover:underline"
                        onClick={() => viewPhoto(s.id, e.id)}>
                        <ImageIcon size={12} />
                        {t('shipTrack.photo.view')}
                      </button>
                    )}
                  </div>
                  {e.note && <p className="text-xs text-[#475569]">{e.note}</p>}
                </li>
              ))}
            </ol>

            {s.canConfirmReceipt && (
              <div className="p-3 rounded-lg bg-[#EAF4FF] space-y-2">
                <p className="text-sm text-[#06245B]">{t('shipTrack.confirmReceipt')}</p>
                <Button size="sm" icon={<CheckCircle size={14} />} onClick={() => onConfirmReceipt?.()}>
                  {t('shipTrack.confirmReceipt.button')}
                </Button>
              </div>
            )}

            {s.canUpdate && (
              <div className="space-y-3">
                {s.nextStatuses.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-[#64748B] mb-1.5">{t('shipTrack.setStatus')}</h3>
                    <div className="flex flex-wrap gap-2">
                      {s.nextStatuses.map((status) => (
                        <Button key={status} variant="outline" size="sm" disabled={updateMutation.isPending}
                          onClick={() => tap(s, status)}>
                          {t(`shipTrack.action.${status}`)}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (link.trim()) updateMutation.mutate({ shipmentId: s.id, payload: { status: s.status, liveLocationUrl: link.trim() } })
                  }}
                  noValidate
                >
                  <DemoFillButton className="w-full" />
                  <div className="grow min-w-[12rem]">
                    <Input label={t('shipTrack.liveLink')} dir="ltr" type="url" value={link}
                      onChange={(e) => setLink(e.target.value)} hint={t('shipTrack.liveLink.hint')} />
                  </div>
                  <Button type="submit" size="sm" variant="outline" disabled={!link.trim()} loading={updateMutation.isPending && !outFor}>
                    {t('shipTrack.liveLink.save')}
                  </Button>
                </form>
              </div>
            )}
          </section>
        ))}
      </div>

      <Modal isOpen={Boolean(outFor)} onClose={() => !updateMutation.isPending && setOutFor(null)} title={t('shipTrack.outDetails')}>
        <form onSubmit={submitOut} className="space-y-3" noValidate dir={isRtl ? 'rtl' : 'ltr'}>
          <DemoFillButton />
          <Input label={t('shipTrack.driverName')} value={out.driverName} maxLength={100}
            onChange={(e) => setOut((o) => ({ ...o, driverName: e.target.value }))} />
          <Input label={t('shipTrack.driverPhone')} dir="ltr" inputMode="tel" value={out.driverPhone} maxLength={20}
            onChange={(e) => setOut((o) => ({ ...o, driverPhone: e.target.value }))} />
          <Input label={t('shipTrack.vehiclePlate')} dir="ltr" value={out.vehiclePlate} maxLength={30}
            onChange={(e) => setOut((o) => ({ ...o, vehiclePlate: e.target.value }))} />
          <Input label={t('shipTrack.eta.field')} type="datetime-local" dir="ltr" value={out.eta}
            onChange={(e) => setOut((o) => ({ ...o, eta: e.target.value }))} />
          <Input label={t('shipTrack.liveLink')} dir="ltr" type="url" value={out.liveLocationUrl}
            hint={t('shipTrack.liveLink.hint')} onChange={(e) => setOut((o) => ({ ...o, liveLocationUrl: e.target.value }))} />
          <Input label={t('shipTrack.note')} value={out.note} maxLength={1000}
            onChange={(e) => setOut((o) => ({ ...o, note: e.target.value }))} />
          <div className="flex flex-col gap-1">
            <label htmlFor="shipment-photo" className="text-sm font-medium text-[#1E293B]">{t('shipTrack.photo')}</label>
            <input id="shipment-photo" type="file" accept={ACCEPT} className="text-sm"
              onChange={(e) => setOut((o) => ({ ...o, photo: e.target.files?.[0] ?? null }))} />
            <p className="text-xs text-[#64748B]">{t('payments.field.fileHint')}</p>
          </div>
          {formError && <p role="alert" className="text-xs text-red-700">{formError}</p>}
          <div className="flex justify-end gap-3 pt-1">
            <Button variant="outline" onClick={() => setOutFor(null)} disabled={updateMutation.isPending}>{t('common.back')}</Button>
            <Button type="submit" loading={updateMutation.isPending}>{t('common.confirm')}</Button>
          </div>
        </form>
      </Modal>
    </Card>
  )
}

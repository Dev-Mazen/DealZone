import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from '../../hooks/useTranslation'
import { useToast } from '../../hooks/useToast'
import { photoService, publicPhotoUrl } from '../../shared/api/services/photoService'
import Card, { CardHeader } from '../ui/Card'
import PhotoPicker from '../photos/PhotoPicker'

export const LOGO_MAX = 1
export const WORKSHOP_MAX = 8

/** One kind of company photo. Every photo is uploaded (or removed) as soon as it is chosen; it is public on the profile. */
function PhotoSection({ kind, photos, max, label, hint, showCamera, onChanged, testId }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [pending, setPending] = useState([])

  const patch = (id, p) => setPending((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)))

  const onAdd = async (files) => {
    const tmp = files.map((file, i) => ({ id: `tmp-${Date.now()}-${i}`, file, previewUrl: URL.createObjectURL(file), status: 'uploading', progress: 0 }))
    setPending((cur) => [...cur, ...tmp])
    for (const item of tmp) {
      try {
        await photoService.uploadMine(kind, item.file, (progress) => patch(item.id, { progress }))
        await onChanged()
        setPending((cur) => cur.filter((x) => x.id !== item.id))
        URL.revokeObjectURL(item.previewUrl)
        toast.success(t('photo.company.saved'))
      } catch (err) {
        patch(item.id, { status: 'error' })
        toast.error(err?.message || t('photo.failed'))
      }
    }
  }

  const onRemove = async (id) => {
    const failed = pending.find((p) => p.id === id)
    if (failed) {
      URL.revokeObjectURL(failed.previewUrl)
      return setPending((cur) => cur.filter((x) => x.id !== id))
    }
    try {
      await photoService.deleteMine(id)
      await onChanged()
      toast.success(t('photo.company.removed'))
    } catch (err) {
      toast.error(err?.message || t('photo.failed'))
    }
  }

  const items = [...photos.map((p) => ({ id: p.id, src: publicPhotoUrl(p.id) })), ...pending]
  return (
    <PhotoPicker items={items} max={max} label={label} hint={hint} showCamera={showCamera} onAdd={onAdd} onRemove={onRemove} testId={testId} />
  )
}

/** Settings card (suppliers): company logo and workshop photos, shown on the public company profile. All optional. */
export default function CompanyPhotosCard({ companyId }) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { data } = useQuery({
    queryKey: ['company-photos', companyId],
    queryFn: () => photoService.listCompany(companyId),
    enabled: !!companyId,
  })
  const photos = data || []
  const refresh = () => qc.invalidateQueries({ queryKey: ['company-photos', companyId] })

  return (
    <Card>
      <CardHeader title={t('photo.company.logo')} subtitle={t('photo.company.workshopHint')} />
      <div className="space-y-6">
        <PhotoSection
          kind="Logo" photos={photos.filter((p) => p.kind === 'Logo')} max={LOGO_MAX} showCamera={false}
          label={t('photo.company.logo')} hint={t('photo.company.logoHint')} onChanged={refresh} testId="logo-picker"
        />
        <PhotoSection
          kind="Workshop" photos={photos.filter((p) => p.kind === 'Workshop')} max={WORKSHOP_MAX}
          label={t('photo.company.workshop')} hint={t('photo.company.workshopHint')} onChanged={refresh} testId="workshop-picker"
        />
      </div>
    </Card>
  )
}

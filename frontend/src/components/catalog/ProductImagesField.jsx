import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../../hooks/useTranslation'
import { photoService, publicPhotoUrl } from '../../shared/api/services/photoService'
import PhotoPicker from '../photos/PhotoPicker'

const idOfPath = (path) => path.split('/').pop()

/**
 * Optional marketplace product images (up to 5). Each photo is uploaded as soon as it is chosen (it belongs to the
 * company, so the product doesn't have to exist yet). `value` is the list of public photo paths kept in
 * `CatalogProduct.ImageUrlsJson`; `onChange` gets the new list. Photos added here and removed again before saving
 * are deleted from the server straight away.
 */
export default function ProductImagesField({ value, onChange, onBusyChange, max = 5, disabled }) {
  const { t } = useTranslation()
  const [pending, setPending] = useState([]) // uploads in flight or failed
  const latest = useRef(value)
  useEffect(() => { latest.current = value }, [value])
  const addedHere = useRef(new Set())
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  const busy = pending.some((p) => p.status === 'uploading')
  useEffect(() => { onBusyChange?.(busy) }, [busy]) // eslint-disable-line react-hooks/exhaustive-deps

  const patch = (id, p) => alive.current && setPending((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)))

  const onAdd = async (files) => {
    const tmp = files.map((file, i) => ({ id: `tmp-${Date.now()}-${i}`, file, previewUrl: URL.createObjectURL(file), status: 'uploading', progress: 0 }))
    setPending((cur) => [...cur, ...tmp])
    for (const item of tmp) {
      try {
        const res = await photoService.uploadMine('Product', item.file, (progress) => patch(item.id, { progress }))
        const path = `/api/v1/company-photos/${res.id}`
        addedHere.current.add(res.id)
        onChange([...latest.current, path])
        alive.current && setPending((cur) => cur.filter((x) => x.id !== item.id))
        URL.revokeObjectURL(item.previewUrl)
      } catch (err) {
        patch(item.id, { status: 'error', error: err?.message })
      }
    }
  }

  const onRemove = (id) => {
    const failed = pending.find((p) => p.id === id)
    if (failed) {
      URL.revokeObjectURL(failed.previewUrl)
      setPending((cur) => cur.filter((x) => x.id !== id))
      return
    }
    onChange(value.filter((p) => p !== id))
    const photoId = idOfPath(id)
    if (addedHere.current.delete(photoId)) photoService.deleteMine(photoId).catch(() => {})
  }

  const items = [...value.map((path) => ({ id: path, src: publicPhotoUrl(path) })), ...pending]
  return (
    <PhotoPicker
      items={items}
      max={max}
      label={t('photo.product.label')}
      hint={t('photo.product.hint')}
      onAdd={onAdd}
      onRemove={onRemove}
      disabled={disabled}
      testId="product-photo-picker"
    />
  )
}

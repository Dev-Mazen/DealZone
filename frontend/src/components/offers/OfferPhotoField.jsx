import { useQuery } from '@tanstack/react-query'
import { useTranslation } from '../../hooks/useTranslation'
import { photoService } from '../../shared/api/services/photoService'
import PhotoPicker from '../photos/PhotoPicker'
import PhotoGallery from '../photos/PhotoGallery'

/**
 * Optional sample / stock photos on a quote form (up to 5). On the revise form, `carriedFromOfferId` is the quote being
 * revised: its photos stay with the new revision and count towards the limit.
 */
export default function OfferPhotoField({ drafts, carriedFromOfferId, max = 5, disabled }) {
  const { t } = useTranslation()
  const { data } = useQuery({
    queryKey: ['offer-photos', carriedFromOfferId],
    queryFn: () => photoService.listOffer(carriedFromOfferId),
    enabled: !!carriedFromOfferId,
    retry: false,
  })
  const carried = data || []

  return (
    <div className="space-y-3" data-testid="offer-photo-field">
      {carried.length > 0 && (
        <div>
          <p className="text-xs text-[#64748B] mb-1.5">{t('photo.carriedOver', { count: carried.length })}</p>
          <PhotoGallery size="sm" photos={carried.map((p) => ({ id: p.id, load: () => photoService.offerBlob(carriedFromOfferId, p.id) }))} />
        </div>
      )}
      <PhotoPicker
        items={drafts.items}
        max={Math.max(0, max - carried.length)}
        label={t('photo.offer.label')}
        hint={t('photo.offer.hint')}
        onAdd={drafts.add}
        onRemove={drafts.remove}
        disabled={disabled}
      />
    </div>
  )
}

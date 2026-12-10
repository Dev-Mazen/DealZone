import { useQuery } from '@tanstack/react-query'
import { useTranslation } from '../../hooks/useTranslation'
import { photoService } from '../../shared/api/services/photoService'
import PhotoGallery from './PhotoGallery'

/** Read-only photos of an RFQ or a quote, loaded with the user's token. Renders nothing when there are none. */
function ServerPhotos({ queryKey, list, blob, title, testId }) {
  const { data } = useQuery({ queryKey, queryFn: list, retry: false, staleTime: 60_000 })
  if (!data?.length) return null
  return (
    <div className="mt-3" data-testid={testId}>
      <p className="text-xs text-[#64748B] mb-1.5">{title}</p>
      <PhotoGallery photos={data.map((p) => ({ id: p.id, load: () => blob(p.id) }))} />
    </div>
  )
}

export function RfqPhotos({ rfqId }) {
  const { t } = useTranslation()
  return (
    <ServerPhotos
      queryKey={['rfq-photos', rfqId]}
      list={() => photoService.listRfq(rfqId)}
      blob={(id) => photoService.rfqBlob(rfqId, id)}
      title={t('photo.rfq.title')}
      testId="rfq-photos"
    />
  )
}

export function OfferPhotos({ offerId }) {
  const { t } = useTranslation()
  return (
    <ServerPhotos
      queryKey={['offer-photos', offerId]}
      list={() => photoService.listOffer(offerId)}
      blob={(id) => photoService.offerBlob(offerId, id)}
      title={t('photo.offer.title')}
      testId="offer-photos"
    />
  )
}

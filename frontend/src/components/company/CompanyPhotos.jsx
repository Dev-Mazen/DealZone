import { useQuery } from '@tanstack/react-query'
import { useTranslation } from '../../hooks/useTranslation'
import { photoService, publicPhotoUrl } from '../../shared/api/services/photoService'
import PhotoGallery from '../photos/PhotoGallery'

/** Public photos of a company (logo and workshop), one query shared by the logo and the workshop gallery. */
export function useCompanyPhotos(companyId) {
  const { data } = useQuery({
    queryKey: ['company-photos', companyId],
    queryFn: () => photoService.listCompany(companyId),
    enabled: !!companyId,
    retry: false,
    staleTime: 60_000,
  })
  const list = data || []
  return {
    logo: list.find((p) => p.kind === 'Logo') || null,
    workshop: list.filter((p) => p.kind === 'Workshop'),
  }
}

/** The company logo, or the first letter of its name when it has none. */
export function CompanyLogo({ companyId, name, className = '', letterClassName = '' }) {
  const { t } = useTranslation()
  const { logo } = useCompanyPhotos(companyId)
  if (logo) {
    return (
      <img src={publicPhotoUrl(logo.id)} alt={t('photo.company.logoAlt', { name: name || '' })} data-testid="company-logo"
        className={`object-cover bg-white border border-slate-200 ${className}`} />
    )
  }
  return <div className={`${className} ${letterClassName}`}>{name?.charAt(0).toUpperCase() || 'S'}</div>
}

/** Workshop photos for the public profile. Renders nothing when there are none. */
export function WorkshopPhotos({ companyId }) {
  const { t } = useTranslation()
  const { workshop } = useCompanyPhotos(companyId)
  if (!workshop.length) return null
  return (
    <div className="mt-6 pt-4 border-t border-[rgba(6,36,91,0.06)]" data-testid="workshop-photos">
      <p className="text-xs text-[#64748B] mb-2">{t('photo.public.workshop')}</p>
      <PhotoGallery photos={workshop.map((p) => ({ id: p.id, src: publicPhotoUrl(p.id) }))} />
    </div>
  )
}

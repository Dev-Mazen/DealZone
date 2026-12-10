import { Link } from 'react-router-dom'
import { Building2, Factory } from 'lucide-react'
import Button from '../ui/Button'
import { useTranslation } from '../../hooks/useTranslation'
import { ROUTES } from '../../constants/routes'
import { rememberSectorIntent } from './sectorIntent'

/** «Register as a buyer / as a supplier» for a closed sector. Links only: no form, nothing is sent from here. */
export default function SectorRegisterButtons({ sector }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col sm:flex-row gap-3 justify-center">
      <Link to={`${ROUTES.REGISTER}?type=buyer`} onClick={() => rememberSectorIntent(sector?.code, 'buyer')}>
        <Button size="sm" icon={<Building2 size={16} />} className="w-full sm:w-auto">{t('sectorPage.registerBuyer')}</Button>
      </Link>
      <Link to={`${ROUTES.REGISTER}?type=supplier`} onClick={() => rememberSectorIntent(sector?.code, 'supplier')}>
        <Button size="sm" variant="outline" icon={<Factory size={16} />} className="w-full sm:w-auto">{t('sectorPage.registerSupplier')}</Button>
      </Link>
    </div>
  )
}

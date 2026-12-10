import { Navigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Truck } from 'lucide-react'
import { shipmentService } from '../../shared/api/services/dealService'
import { useTranslation } from '../../hooks/useTranslation'
import { PageSpinner } from '../../components/ui/Spinner'
import EmptyState from '../../components/ui/EmptyState'
import { ROUTES } from '../../constants/routes'

/**
 * P2 L-05: the shipment lives in one place, the tracking card of its order. The old per-shipment screen
 * (which showed the carrier / provider) is gone; this route only forwards old links to the order.
 */
export default function ShipmentDetailPage() {
  const { shipmentId } = useParams()
  const { t } = useTranslation()

  const { data: shipment, isLoading } = useQuery({
    queryKey: ['shipment', shipmentId],
    queryFn: () => shipmentService.get(shipmentId),
    enabled: !!shipmentId,
  })

  if (isLoading) return <PageSpinner />

  if (!shipment?.dealId) {
    return (
      <EmptyState
        icon={Truck}
        title={t('shipmentPage.notFound.title')}
        description={t('shipmentPage.notFound.body')}
      />
    )
  }

  return <Navigate to={`${ROUTES.DEAL_DETAIL(shipment.dealId)}#shipment-tracking`} replace />
}

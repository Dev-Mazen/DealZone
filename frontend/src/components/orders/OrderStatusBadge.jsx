import Badge from '../ui/Badge'
import { useTranslation } from '../../hooks/useTranslation'
import { orderStatusLabel, orderStatusVariant } from '../../utils/orderStatus'

/** The one place that renders an order status name (same text on every page, AR/EN from i18n). */
export default function OrderStatusBadge({ status, source, className = '' }) {
  const { language } = useTranslation()
  return (
    <Badge variant={orderStatusVariant(status)} className={className}>
      {orderStatusLabel(status, language, source)}
    </Badge>
  )
}

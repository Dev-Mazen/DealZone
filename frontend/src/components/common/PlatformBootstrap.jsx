import { useEffect } from 'react'
import { usePublicSettings } from '../../hooks/usePublicSettings'
import { useCurrencyStore } from '../../store/currencyStore'

/** Loads the public settings once and keeps the platform currency in step. Renders nothing. */
export default function PlatformBootstrap() {
  const { settings } = usePublicSettings()
  const setCurrency = useCurrencyStore((s) => s.setCurrency)
  useEffect(() => {
    if (settings?.currency) setCurrency(settings.currency)
  }, [settings?.currency, setCurrency])
  return null
}

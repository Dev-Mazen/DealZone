import { Navigate } from 'react-router-dom'
import { useFeatureFlags } from '../../hooks/useFeatureFlags'
import { FullPageSpinner } from '../ui/Spinner'

/**
 * Renders children only when the feature flag is ON; otherwise redirects.
 * The API enforces the same flags, so this only keeps the UI consistent.
 */
export default function FeatureRoute({ feature, redirectTo = '/', children }) {
  const { isEnabled, isLoading } = useFeatureFlags()

  if (isLoading) return <FullPageSpinner />
  if (!isEnabled(feature)) return <Navigate to={redirectTo} replace />
  return children
}

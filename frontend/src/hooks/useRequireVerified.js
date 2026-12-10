import { useCallback, useContext } from 'react'
import { usePermissions } from './usePermissions'
import { VerificationPromptContext } from '../components/verification/VerificationPrompt'

/**
 * Browse mode gate. An unverified company can look around like a visitor; the moment it tries to DO
 * something, `guard(fn)` opens the "complete your verification" prompt instead of running `fn`.
 * The backend still enforces the rule; this only gives a clear path forward.
 */
export function useRequireVerified() {
  const { isVerified, isSystemAdmin } = usePermissions()
  const prompt = useContext(VerificationPromptContext)
  const allowed = isVerified || isSystemAdmin

  const promptVerification = useCallback(() => prompt?.show?.(), [prompt])

  /** Returns true when allowed; otherwise opens the prompt and returns false. */
  const requireVerified = useCallback(() => {
    if (allowed) return true
    promptVerification()
    return false
  }, [allowed, promptVerification])

  /** Wraps a click/submit handler. */
  const guard = useCallback(
    (fn) => (...args) => {
      if (!requireVerified()) {
        args[0]?.preventDefault?.()
        return undefined
      }
      return fn?.(...args)
    },
    [requireVerified],
  )

  return { isVerified: allowed, guard, requireVerified, promptVerification }
}

export default useRequireVerified

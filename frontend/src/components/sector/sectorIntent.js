/**
 * A visitor who clicks "Register as a buyer / supplier" on a closed sector's page: the choice is remembered on this
 * device only (no account, no server call, nothing collected) so the company form can preselect the sector.
 */
export const SECTOR_INTENT_KEY = 'dz_sector_intent'

export function rememberSectorIntent(code, type, storage = globalThis.localStorage) {
  try {
    if (code) storage?.setItem(SECTOR_INTENT_KEY, code)
    if (type) storage?.setItem('dz_user_intent', type)
  } catch { /* storage blocked: the visitor just picks the sector again */ }
}

export function readSectorIntent(storage = globalThis.localStorage) {
  try { return storage?.getItem(SECTOR_INTENT_KEY) || null } catch { return null }
}

export function clearSectorIntent(storage = globalThis.localStorage) {
  try { storage?.removeItem(SECTOR_INTENT_KEY) } catch { /* ignore */ }
}

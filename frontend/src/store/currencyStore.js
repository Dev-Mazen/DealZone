import { create } from 'zustand'

/**
 * P2 D-08: the platform currency (Platform:Currency, served by /settings/public). 'EGP' only until it loads.
 * Amounts that carry their own currency code always use that one.
 */
export const useCurrencyStore = create((set) => ({
  currency: 'EGP',
  setCurrency: (currency) => set({ currency: String(currency || 'EGP').toUpperCase() }),
}))

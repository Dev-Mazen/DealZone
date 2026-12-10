/**
 * P2 T-14: Arabic is the default on the first visit, whatever the browser language is.
 * A language the user chose (saved by the language switch) always wins.
 */
export const DEFAULT_LANGUAGE = 'ar'

export function getSavedLanguage() {
  try {
    const saved = localStorage.getItem('dz_lang')
    return saved === 'ar' || saved === 'en' ? saved : null
  } catch {
    return null
  }
}

export const getInitialLanguage = () => getSavedLanguage() ?? DEFAULT_LANGUAGE

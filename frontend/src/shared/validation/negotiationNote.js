// Same rule as backend NegotiationNote: a short note on a structured counter-offer, never a chat.
export const NEGOTIATION_NOTE_MAX = 300

// 10+ digits with optional spaces/dashes/dots/brackets (Latin, Arabic-Indic or Persian digits).
const PHONE = /(?:\+?[0-9٠-٩۰-۹][\s\-.()]*){10,}/
const EMAIL = /[A-Za-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[A-Za-z0-9.-]+\.[A-Za-z]{2,}/i
const LINK = /(?:https?:\/\/|www\.|\bwa\.me\b|\bt\.me\b|\b[A-Za-z0-9-]+\.(?:com|net|org|eg|io|me|co|info|biz|app|link|ly|site|online|store)\b)/i

export function containsContactInfo(text) {
  if (!text || !text.trim()) return false
  return PHONE.test(text) || EMAIL.test(text) || LINK.test(text)
}

/** Returns an i18n key for the error, or null when the note is fine (empty is fine). */
export function negotiationNoteError(text) {
  if (!text || !text.trim()) return null
  if (text.trim().length > NEGOTIATION_NOTE_MAX) return 'negotiation.note.tooLong'
  return containsContactInfo(text) ? 'negotiation.note.contact' : null
}

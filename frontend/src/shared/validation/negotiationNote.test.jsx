import { describe, it, expect } from 'vitest'
import { negotiationNoteError, NEGOTIATION_NOTE_MAX } from './negotiationNote'

describe('negotiationNoteError', () => {
  it.each([
    '',
    null,
    'Can you deliver by 12/12/2026? We need 300 m of 180 GSM cotton.',
    'السعر 12500 جنيه للطن، والتسليم خلال 10 أيام',
    'Width 150 cm, colour navy, quantity 1,000,000 m',
  ])('accepts a normal note: %s', (note) => {
    expect(negotiationNoteError(note)).toBeNull()
  })

  it.each([
    'call me 01012345678',
    'كلمني على 010 1234 5678',
    '+20 101 234 5678',
    'رقمي ٠١٠١٢٣٤٥٦٧٨',
    'mail sales@weaver.com',
    'sales (at) weaver.com',
    'see https://example.org/catalog',
    'www.weaver-eg.com',
    'wa.me/201012345678',
    'our site weaver.eg',
  ])('rejects contact details: %s', (note) => {
    expect(negotiationNoteError(note)).toBe('negotiation.note.contact')
  })

  it('limits notes to 300 characters', () => {
    expect(NEGOTIATION_NOTE_MAX).toBe(300)
    expect(negotiationNoteError('a'.repeat(300))).toBeNull()
    expect(negotiationNoteError('a'.repeat(301))).toBe('negotiation.note.tooLong')
  })
})

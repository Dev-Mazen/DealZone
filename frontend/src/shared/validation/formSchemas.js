import { z } from 'zod'
import { getTranslation } from '../../hooks/useTranslation'

// These builders run outside React components: they read the texts for the given language directly.
const trFor = (isAr) => (key) => getTranslation(key, isAr ? 'ar' : 'en')

/**
 * Egyptian mobile (same rule as the backend EgyptianMobile):
 * 01XXXXXXXXX, +201XXXXXXXXX or 00201XXXXXXXXX, operator digit 0/1/2/5.
 * Test it on a cleaned value (see cleanPhoneInput). Format check only: the number is not verified.
 */
export const EGYPT_PHONE_REGEX = /^(?:\+20|0020|0)1[0125]\d{8}$/

/** Removes spaces, dashes and brackets and converts Arabic-Indic digits to 0-9. */
export function cleanPhoneInput(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/[\s\-()]/g, '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
}

/** Returns +201XXXXXXXXX, or null when empty/invalid. Same output as the backend. */
export function normalizeEgyptianMobile(raw) {
  const clean = cleanPhoneInput(raw)
  if (!EGYPT_PHONE_REGEX.test(clean)) return null
  return '+20' + clean.replace(/^(?:\+20|0020|0)/, '')
}

/**
 * Strong password regex patterns matching backend FluentValidation:
 * - Min 8 chars
 * - >= 1 uppercase letter [A-Z]
 * - >= 1 lowercase letter [a-z]
 * - >= 1 digit [0-9]
 * - >= 1 special character [^a-zA-Z0-9]
 */
export function createPasswordSchema(isAr = false) {
  const t = trFor(isAr)
  return z
    .string()
    .min(1, t('formSchemas.passwordIsRequired'))
    .min(8, t('formSchemas.passwordMustBeAt'))
    .regex(/[A-Z]/, t('formSchemas.mustContainAtLeast4'))
    .regex(/[a-z]/, t('formSchemas.mustContainAtLeast3'))
    .regex(/[0-9]/, t('formSchemas.mustContainAtLeast2'))
    .regex(/[^a-zA-Z0-9]/, t('formSchemas.mustContainAtLeast'))
}

export function createEmailSchema(isAr = false) {
  const t = trFor(isAr)
  return z
    .string()
    .trim()
    .min(1, t('formSchemas.emailAddressIsRequired'))
    .email(t('formSchemas.invalidEmailAddress'))
    .max(256, t('formSchemas.emailCannotExceed256'))
}

export function createPhoneSchema(isAr = false, required = false) {
  const lang = isAr ? 'ar' : 'en'
  const invalid = getTranslation('phone.invalid', lang)
  const schema = z.string().trim()
  if (!required) {
    return schema
      .optional()
      .refine((val) => !val || normalizeEgyptianMobile(val) !== null, { message: invalid })
      .transform((val) => (val ? normalizeEgyptianMobile(val) : val))
  }
  return schema
    .min(1, getTranslation('phone.required', lang))
    .refine((val) => normalizeEgyptianMobile(val) !== null, { message: invalid })
    .transform((val) => normalizeEgyptianMobile(val))
}

export function getRegisterSchema(isAr = false) {
  const t = trFor(isAr)
  return z
    .object({
      fullName: z
        .string()
        .trim()
        .min(1, t('profile.fullNameIsRequired'))
        .min(3, t('formSchemas.fullNameMustBe'))
        .max(150, t('formSchemas.fullNameCannotExceed')),
      email: createEmailSchema(isAr),
      phoneNumber: createPhoneSchema(isAr, true),
      password: createPasswordSchema(isAr),
      confirmPassword: z.string().min(1, t('formSchemas.pleaseConfirmYourPassword')),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: t('formSchemas.passwordsDonTMatch'),
      path: ['confirmPassword'],
    })
}

export function getLoginSchema(isAr = false) {
  const t = trFor(isAr)
  return z.object({
    email: createEmailSchema(isAr),
    password: z.string().min(1, t('formSchemas.passwordIsRequired')),
  })
}

export function getResetPasswordSchema(isAr = false) {
  const t = trFor(isAr)
  return z
    .object({
      newPassword: createPasswordSchema(isAr),
      confirmPassword: z.string().min(1, t('formSchemas.pleaseConfirmYourPassword')),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: t('formSchemas.passwordsDonTMatch'),
      path: ['confirmPassword'],
    })
}

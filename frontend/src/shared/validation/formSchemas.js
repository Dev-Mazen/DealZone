import { z } from 'zod'
import { getTranslation } from '../../hooks/useTranslation'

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
  return z
    .string()
    .min(1, isAr ? 'كلمة المرور مطلوبة' : 'Password is required')
    .min(8, isAr ? 'كلمة المرور يجب أن لا تقل عن 8 أحرف' : 'Password must be at least 8 characters')
    .regex(/[A-Z]/, isAr ? 'يجب أن تحتوي على حرف كبير واحد على الأقل (A-Z)' : 'Must contain at least one uppercase letter (A-Z)')
    .regex(/[a-z]/, isAr ? 'يجب أن تحتوي على حرف صغير واحد على الأقل (a-z)' : 'Must contain at least one lowercase letter (a-z)')
    .regex(/[0-9]/, isAr ? 'يجب أن تحتوي على رقم واحد على الأقل (0-9)' : 'Must contain at least one digit (0-9)')
    .regex(/[^a-zA-Z0-9]/, isAr ? 'يجب أن تحتوي على رمز خاص واحد على الأقل (!@#$%...)' : 'Must contain at least one special character (!@#$%...)')
}

export function createEmailSchema(isAr = false) {
  return z
    .string()
    .trim()
    .min(1, isAr ? 'البريد الإلكتروني مطلوب' : 'Email address is required')
    .email(isAr ? 'صيغة البريد الإلكتروني غير صحيحة' : 'Invalid email address')
    .max(256, isAr ? 'البريد الإلكتروني لا يتجاوز 256 حرف' : 'Email cannot exceed 256 characters')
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
  return z
    .object({
      fullName: z
        .string()
        .trim()
        .min(1, isAr ? 'الاسم الكامل مطلوب' : 'Full name is required')
        .min(3, isAr ? 'الاسم يجب أن لا يقل عن 3 أحرف' : 'Full name must be at least 3 characters')
        .max(150, isAr ? 'الاسم لا يتجاوز 150 حرف' : 'Full name cannot exceed 150 characters'),
      email: createEmailSchema(isAr),
      phoneNumber: createPhoneSchema(isAr, true),
      password: createPasswordSchema(isAr),
      confirmPassword: z.string().min(1, isAr ? 'يرجى تأكيد كلمة المرور' : 'Please confirm your password'),
    })
    .refine((data) => data.password === data.confirmPassword, {
      message: isAr ? 'كلمتا المرور غير متطابقتين' : "Passwords don't match",
      path: ['confirmPassword'],
    })
}

export function getLoginSchema(isAr = false) {
  return z.object({
    email: createEmailSchema(isAr),
    password: z.string().min(1, isAr ? 'كلمة المرور مطلوبة' : 'Password is required'),
  })
}

export function getResetPasswordSchema(isAr = false) {
  return z
    .object({
      newPassword: createPasswordSchema(isAr),
      confirmPassword: z.string().min(1, isAr ? 'يرجى تأكيد كلمة المرور' : 'Please confirm your password'),
    })
    .refine((data) => data.newPassword === data.confirmPassword, {
      message: isAr ? 'كلمتا المرور غير متطابقتين' : "Passwords don't match",
      path: ['confirmPassword'],
    })
}

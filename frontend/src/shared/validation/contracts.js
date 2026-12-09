import { z } from 'zod'

/**
 * Validation schemas matching backend FluentValidation contracts.
 */

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
})


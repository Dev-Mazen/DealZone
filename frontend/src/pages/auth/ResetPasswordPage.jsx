import { useState } from 'react'
import { useSearchParams, useNavigate, Link } from 'react-router-dom'
import { Lock, Eye, EyeOff, CheckCircle } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { authService } from '../../shared/api/services/authService'
import { useTranslation } from '../../hooks/useTranslation'
import Button from '../../components/ui/Button'
import Logo from '../../components/common/Logo'
import Input from '../../components/ui/Input'
import { getResetPasswordSchema } from '../../shared/validation/formSchemas'
import DemoFillButton from '../../components/common/DemoAutofill'

// Schema dynamically loaded via getResetPasswordSchema(isAr)

export default function ResetPasswordPage() {
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [apiError, setApiError] = useState('')
  const [showPw, setShowPw] = useState(false)

  const email = params.get('email') || ''
  const token = params.get('token') || ''

  const { register, handleSubmit, watch, formState: { errors } } = useForm({
    resolver: zodResolver(getResetPasswordSchema(isAr)),
    mode: 'onChange',
  })

  const newPwVal = watch('newPassword') || ''
  const hasMinLen = newPwVal.length >= 8
  const hasUpper = /[A-Z]/.test(newPwVal)
  const hasLower = /[a-z]/.test(newPwVal)
  const hasNum = /[0-9]/.test(newPwVal)
  const hasSpecial = /[^a-zA-Z0-9]/.test(newPwVal)

  if (!email || !token) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center">
          <p className="text-[#EF4444] mb-4">
            {t('resetPassword.invalidResetLink')}
          </p>
          <Link to="/forgot-password">
            <Button variant="primary">
              {t('resetPassword.requestNewLink')}
            </Button>
          </Link>
        </div>
      </div>
    )
  }

  const onSubmit = async (data) => {
    setLoading(true)
    setApiError('')
    try {
      await authService.resetPassword(email, token, data.newPassword)
      setSuccess(true)
    } catch (err) {
      setApiError(err?.problem?.detail || (t('resetPassword.resetFailedTheLink')))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-xl p-8 border border-[rgba(6,36,91,0.06)]">
          <div className="flex justify-center mb-6">
            <Logo size="lg" link={true} />
          </div>

          {success ? (
            <>
              <div className="w-16 h-16 mx-auto mb-6 bg-[#D1FAE5] rounded-2xl flex items-center justify-center">
                <CheckCircle size={36} className="text-[#10B981]" />
              </div>
              <h1 className="text-2xl font-bold text-[#06245B] text-center mb-2">
                {t('resetPassword.passwordReset')}
              </h1>
              <p className="text-[#64748B] text-center mb-8 text-sm">
                {t('resetPassword.youCanNowLog')}
              </p>
              <Button variant="primary" fullWidth onClick={() => navigate('/login')}>
                {t('resetPassword.goToLogin')}
              </Button>
            </>
          ) : (
            <>
              <div className="w-16 h-16 mx-auto mb-6 bg-[#06245B] rounded-2xl flex items-center justify-center">
                <Lock size={28} className="text-white" />
              </div>
              <h1 className="text-2xl font-bold text-[#06245B] text-center mb-2">
                {t('resetPassword.resetPassword2')}
              </h1>
              <p className="text-[#64748B] text-center mb-8 text-sm">
                {t('resetPassword.resetPasswordForEmail', { email })}
              </p>

              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <DemoFillButton />
                <Input
                  type={showPw ? 'text' : 'password'}
                  label={t('resetPassword.newPassword')}
                  {...register('newPassword')}
                  error={errors.newPassword?.message}
                  startIcon={<Lock size={18} />}
                  endIcon={
                    <button
                      type="button"
                      onClick={() => setShowPw((v) => !v)}
                      className="text-[#64748B] hover:text-[#06245B]"
                      tabIndex={-1}
                    >
                      {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  }
                  autoComplete="new-password"
                />

                {newPwVal.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] space-y-1">
                    <div className="font-semibold text-slate-700 mb-1">
                      {t('register.passwordRequirements')}
                    </div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
                      <span className={hasMinLen ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {hasMinLen ? '✓' : '○'} {t('register.atLeast8Chars')}
                      </span>
                      <span className={hasUpper ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {hasUpper ? '✓' : '○'} {t('register.uppercaseLetter')}
                      </span>
                      <span className={hasLower ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {hasLower ? '✓' : '○'} {t('register.lowercaseLetter')}
                      </span>
                      <span className={hasNum ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {hasNum ? '✓' : '○'} {t('register.number09')}
                      </span>
                      <span className={hasSpecial ? 'text-emerald-600 font-medium' : 'text-slate-400'}>
                        {hasSpecial ? '✓' : '○'} {t('register.specialSymbol')}
                      </span>
                    </div>
                  </div>
                )}

                <Input
                  type={showPw ? 'text' : 'password'}
                  label={t('register.confirmPassword')}
                  {...register('confirmPassword')}
                  error={errors.confirmPassword?.message}
                  startIcon={<Lock size={18} />}
                  autoComplete="new-password"
                />

                {apiError && (
                  <p className="text-[#EF4444] text-sm text-center">{apiError}</p>
                )}

                <Button type="submit" variant="primary" fullWidth loading={loading}>
                  {t('resetPassword.resetPassword')}
                </Button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

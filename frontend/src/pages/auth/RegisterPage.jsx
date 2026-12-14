import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Mail, Lock, User, Phone, Factory, Building2, Eye, EyeOff, ShieldCheck, TrendingUp, Handshake } from 'lucide-react'
import { authService } from '../../shared/api/services/authService'
import { useToast } from '../../hooks/useToast'
import { useTranslation } from '../../hooks/useTranslation'
import { useFeatureFlags, FEATURES } from '../../hooks/useFeatureFlags'
import Input from '../../components/ui/Input'
import Button from '../../components/ui/Button'
import Alert from '../../components/ui/Alert'
import Logo from '../../components/common/Logo'
import { SITE_IMAGES } from '../../components/public/SiteImage'
import { getRegisterSchema } from '../../shared/validation/formSchemas'
import DemoFillButton from '../../components/common/DemoAutofill'

// Schema is dynamically generated using getRegisterSchema(isAr)

const trustPoints = [
  {
    icon: ShieldCheck,
    key: 'register.trust.verified',
  },
  {
    icon: TrendingUp,
    key: 'register.trust.suppliers',
  },
  {
    icon: Handshake,
    key: 'register.trust.structured',
  },
]

export default function RegisterPage() {
  const navigate = useNavigate()
  const { t, language } = useTranslation()
  const showLegal = useFeatureFlags().isEnabled(FEATURES.LEGAL_PAGES)
  const isAr = language === 'ar'
  const toast = useToast()
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [searchParams] = useSearchParams()
  const [accountIntent, setAccountIntent] = useState(searchParams.get('type') === 'supplier' ? 'supplier' : 'buyer') // 'buyer' | 'supplier'

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(getRegisterSchema(isAr)),
    mode: 'onChange',
  })

  const passwordVal = watch('password') || ''
  const hasMinLen = passwordVal.length >= 8
  const hasUpper = /[A-Z]/.test(passwordVal)
  const hasLower = /[a-z]/.test(passwordVal)
  const hasNum = /[0-9]/.test(passwordVal)
  const hasSpecial = /[^a-zA-Z0-9]/.test(passwordVal)

  const onSubmit = async (data) => {
    setIsLoading(true)
    setErrorMsg('')
    try {
      localStorage.setItem('dz_user_intent', accountIntent)
      const { confirmPassword: _, ...payload } = data
      const res = await authService.register({ ...payload, accountIntent })
      toast.success(
        t('register.accountCreatedPleaseCheck'),
      )
      const token = res?.confirmationToken
      if (token) {
        navigate(`/confirm-email?email=${encodeURIComponent(data.email)}&token=${encodeURIComponent(token)}`)
      } else {
        navigate(`/confirm-email?email=${encodeURIComponent(data.email)}`)
      }
    } catch (err) {
      setErrorMsg(
        err?.problem?.detail ||
          (t('register.registrationFailedPleaseTry')),
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="py-2 sm:py-6" dir={isAr ? 'rtl' : 'ltr'}>
      {/* One card holds both halves, so they always share the same height and sit side by side. */}
      <div className="mx-auto w-full max-w-6xl flex items-stretch bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden">
        {/* ── Brand panel with a fabric photo (desktop only) ── */}
        <div className="hidden lg:flex lg:w-[46%] relative overflow-hidden">
          <img
            src={SITE_IMAGES.fabrics.src}
            width={SITE_IMAGES.fabrics.width}
            height={SITE_IMAGES.fabrics.height}
            alt=""
            aria-hidden="true"
            loading="eager"
            decoding="async"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#06245B]/85 via-[#06245B]/70 to-[#06245B]/95" />

          <div className="relative z-10 p-10 xl:p-12 flex flex-col justify-between w-full text-white">
            {/* Logo + tagline */}
            <div>
              <Logo size="lg" variant="white" link={false} />
              <p className="mt-4 text-sm font-medium text-[#00D9F5]">
                {t('register.b2bRawMaterialsSourcing')}
              </p>
            </div>

            {/* Headline + trust points */}
            <div className="space-y-6">
              <h2 className="text-3xl xl:text-4xl font-extrabold leading-tight text-white">
                {t('register.hero.line1')}{' '}
                <span className="block text-[#00D9F5]">{t('register.hero.line2')}</span>
              </h2>
              <ul className="space-y-3">
                {trustPoints.map(({ icon: Icon, key }) => (
                  <li
                    key={key}
                    className="flex items-center gap-3 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm px-4 py-3"
                  >
                    <span className="w-9 h-9 rounded-xl bg-[#00D9F5]/20 border border-[#00D9F5]/30 flex items-center justify-center shrink-0">
                      <Icon size={18} className="text-[#00D9F5]" />
                    </span>
                    <span className="text-sm text-white/90 leading-snug">{t(key)}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Slogan */}
            <p className="text-xs font-semibold tracking-wide text-white/60">
              {t('landing.v2.cta.slogan')}
            </p>
          </div>
        </div>

        {/* ── Form panel ── */}
        <div className="flex-1 flex items-center justify-center px-5 py-8 sm:px-10 sm:py-10 lg:px-14">
          <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="flex justify-center mb-6 lg:hidden">
            <Logo size="lg" link={true} />
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B] text-center mb-1 tracking-tight">
              {t('register.createYourAccount')}
            </h1>
            <p className="text-sm text-[#64748B] text-center mb-7">
              {t('auth.register.subtitle')}
            </p>

            {/* Account Intent Selector */}
            <div className="mb-6">
              <label className="block text-xs font-bold text-[#06245B] mb-2 uppercase tracking-wider">
                {t('register.primaryBusinessActivity')}
              </label>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { key: 'buyer', Icon: Factory, label: 'register.intent.buyer', sub: 'register.intent.buyerSub' },
                  { key: 'supplier', Icon: Building2, label: 'register.intent.supplier', sub: 'register.intent.supplierSub' },
                ].map(({ key, Icon, label, sub }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAccountIntent(key)}
                    className={`p-3 rounded-2xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                      accountIntent === key
                        ? 'border-[#1266D6] bg-[#EAF4FF] text-[#06245B] shadow-sm ring-2 ring-[#1266D6]/20'
                        : 'border-slate-200 hover:border-slate-300 text-[#64748B] bg-[#F4F7FB]/50'
                    }`}
                  >
                    <Icon size={20} className={accountIntent === key ? 'text-[#1266D6]' : 'text-[#64748B]'} />
                    <span className="text-xs font-bold leading-tight">{t(label)}</span>
                    <span className="text-[10px] text-slate-500 leading-none">{t(sub)}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Error alert */}
            {errorMsg && (
              <Alert type="error" dismissible onDismiss={() => setErrorMsg('')} className="mb-5">
                {errorMsg}
              </Alert>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <DemoFillButton />
              <Input
                {...register('fullName')}
                label={t('profile.fullName')}
                placeholder={t('auth.placeholder.fullName')}
                startIcon={<User size={18} />}
                error={errors.fullName?.message}
                required
                autoComplete="name"
              />

              <Input
                {...register('email')}
                type="email"
                label={t('confirmEmail.emailAddress')}
                placeholder="ahmed@company.com"
                startIcon={<Mail size={18} />}
                error={errors.email?.message}
                required
                autoComplete="email"
              />

              <Input
                {...register('phoneNumber')}
                type="tel"
                inputMode="tel"
                dir="ltr"
                label={t('phone.label')}
                placeholder={t('phone.placeholder')}
                startIcon={<Phone size={18} />}
                error={errors.phoneNumber?.message}
                helperText={t('phone.hint')}
                required
                autoComplete="tel"
              />

              <Input
                {...register('password')}
                type={showPassword ? 'text' : 'password'}
                label={t('auth.login.password')}
                placeholder="••••••••"
                startIcon={<Lock size={18} />}
                endIcon={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-[#64748B] hover:text-[#06245B] transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                }
                error={errors.password?.message}
                required
                autoComplete="new-password"
              />

              {passwordVal.length > 0 && (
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
                {...register('confirmPassword')}
                type={showConfirm ? 'text' : 'password'}
                label={t('register.confirmPassword')}
                placeholder="••••••••"
                startIcon={<Lock size={18} />}
                endIcon={
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="text-[#64748B] hover:text-[#06245B] transition-colors"
                    tabIndex={-1}
                  >
                    {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                }
                error={errors.confirmPassword?.message}
                required
                autoComplete="new-password"
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={isLoading}
                className="mt-6 font-bold shadow-lg shadow-cyan-500/20"
              >
                {t('register.createAccount')}
              </Button>

              {showLegal && (
              <p className="text-xs text-center text-[#64748B] leading-5">
                {t('register.agreePrefix')}{' '}
                <Link to="/terms" target="_blank" className="text-[#1266D6] font-semibold hover:underline">{t('legal.terms.title')}</Link>{' '}
                {t('register.agreeAnd')}{' '}
                <Link to="/privacy" target="_blank" className="text-[#1266D6] font-semibold hover:underline">{t('legal.privacy.title')}</Link>
              </p>
              )}
            </form>

            <div className="mt-8 pt-6 border-t border-slate-100 text-center text-sm text-[#64748B]">
              {t('auth.register.hasAccount')}{' '}
              <Link to="/login" className="text-[#1266D6] font-bold hover:text-[#06245B] transition-colors">
                {t('auth.login.submit')}
              </Link>
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  )
}

import { useState, useEffect } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Building2,
  Factory,
  FileText,
  MapPin,
  Mail,
  Phone,
  Globe,
  CheckCircle2,
  Sparkles,
  Layers,
} from 'lucide-react'
import { companyService } from '../../shared/api/services/companyService'
import { authService } from '../../shared/api/services/authService'
import { useAuthStore } from '../../store/authStore'
import { useToast } from '../../hooks/useToast'
import { useTranslation } from '../../hooks/useTranslation'
import Input from '../../components/ui/Input'
import { EGYPT_PHONE_REGEX } from '../../shared/validation/formSchemas'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import { useGovernorates } from '../../hooks/useGovernorates'
import { useSectors } from '../../hooks/useSectors'
import { readSectorIntent, clearSectorIntent } from '../../components/sector/sectorIntent'
import { SectorCards } from '../../components/rfq/wizard/WizardFields'
import SupplierQuickProfile from '../../components/company/SupplierQuickProfile'
import { supplierProfilePayload } from '../../utils/supplierProfile'

const getCompanySchema = (isAr, t) =>
  z.object({
    // The company (trade) name is the one required name; the legal name is optional.
    legalName: z
      .string()
      .trim()
      .min(3, t('companyOnboarding.legalNameMustBe'))
      .or(z.literal(''))
      .optional(),
    tradeName: z
      .string()
      .trim()
      .min(1, t('companyOnboarding.tradeNameIsRequired'))
      .min(2, t('companyOnboarding.tradeNameMustBe')),
    // Phase 3.5: the sector comes from the sector table (open or closed). industrySector holds its English name.
    sectorId: z.string().min(1, t('companyOnboarding.industrySectorIsRequired')),
    industrySector: z.string().trim().min(1, t('companyOnboarding.industrySectorIsRequired')),
    notifyOnSectorOpen: z.boolean().optional(),
    city: z.string().trim().min(1, t('companyOnboarding.cityIsRequired')),
    governorate: z.string().trim().min(1, t('companyOnboarding.governorateIsRequired')),
    description: z.string().optional(),
    website: z
      .string()
      .trim()
      .url(t('companyOnboarding.mustBeAValid2'))
      .optional()
      .or(z.literal('')),
    // P2 A-11: optional like the commercial register; the format is checked only when a value is entered.
    taxIdNumber: z
      .string()
      .trim()
      .regex(
        /^(?:\d{3}-\d{3}-\d{3}|\d{9})$/,
        t('companyOnboarding.egyptianTaxIdMust')
      )
      .or(z.literal(''))
      .optional(),
    // Item 14: optional. Suppliers without a commercial register are verified by a field visit.
    commercialRegistrationNumber: z
      .string()
      .trim()
      .regex(/^\d{4,10}$/, t('company.crInvalid'))
      .or(z.literal(''))
      .optional(),
    corporateEmail: z
      .string()
      .trim()
      .min(1, t('companyOnboarding.corporateEmailIsRequired'))
      .email(t('companyOnboarding.invalidCorporateEmailAddress')),
    corporatePhone: z
      .string()
      .trim()
      .min(1, t('companyOnboarding.corporatePhoneIsRequired'))
      .refine(
        (val) => EGYPT_PHONE_REGEX.test(val.replace(/\s+/g, '')),
        t('companyOnboarding.mustBeAValid')
      ),
    addressLine1: z
      .string()
      .trim()
      .min(1, t('companyOnboarding.addressIsRequired'))
      .min(5, t('companyOnboarding.addressLine1Must')),
    addressLine2: z.string().optional(),
    postalCode: z.string().optional(),
    // Supplier-only quick answers (all optional).
    minimumOrder: z.string().trim().max(60).optional(),
    issuesInvoices: z.enum(['', 'yes', 'no']).optional(),
    yearsActive: z
      .string()
      .trim()
      .refine((v) => v === '' || (/^\d{1,3}$/.test(v) && Number(v) <= 120), t('onboarding.supplier.yearsInvalid'))
      .optional(),
  })

export default function CompanyOnboardingPage() {
  const navigate = useNavigate()
  const { t, language } = useTranslation()
  const isAr = language === 'ar'
  const { options: governorateOptions } = useGovernorates(isAr)
  const toast = useToast()
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)
  const [isLoading, setIsLoading] = useState(false)
  // Buyer or supplier is stored with the account; localStorage is only the fallback for older sign-ups.
  const [userIntent, setUserIntent] = useState(
    () => user?.accountIntent?.toLowerCase() || localStorage.getItem('dz_user_intent') || 'buyer'
  )
  const { sectors, isLoading: sectorsLoading } = useSectors()

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(getCompanySchema(isAr, t)),
    mode: 'onChange',
    defaultValues: {
      sectorId: '',
      industrySector: '',
      notifyOnSectorOpen: false,
      legalName: '',
      corporateEmail: user?.email || '',
      corporatePhone: user?.phoneNumber || '',
      minimumOrder: '',
      issuesInvoices: '',
      yearsActive: '',
    },
  })

  const currentSectorId = watch('sectorId')
  const chosenSector = sectors.find((s) => s.id === currentSectorId)
  const chosenIsClosed = !!chosenSector && !chosenSector.isOpen
  const chooseSector = (id) => {
    const sec = sectors.find((s) => s.id === id)
    setValue('sectorId', id, { shouldValidate: true })
    setValue('industrySector', sec?.nameEn || '', { shouldValidate: true })
    if (sec?.isOpen) setValue('notifyOnSectorOpen', false)
  }

  // A visitor who chose a closed sector on its public page arrives here with that sector preselected.
  useEffect(() => {
    if (sectorsLoading || currentSectorId) return
    const code = readSectorIntent()
    if (!code) return
    const sec = sectors.find((s) => s.code?.toLowerCase() === code.toLowerCase())
    if (sec) chooseSector(sec.id)
    clearSectorIntent()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectorsLoading, sectors])

  if (user?.isSystemAdmin) {
    return <Navigate to="/admin/verification" replace />
  }

  const onSubmit = async (data) => {
    setIsLoading(true)
    try {
      const typeMapping = {
        buyer: 'Buyer',
        supplier: 'Supplier',
      }
      const { minimumOrder: _m, issuesInvoices: _i, yearsActive: _y, ...rest } = data
      const payload = {
        ...rest,
        legalName: data.legalName?.trim() || null,
        ...(userIntent === 'supplier' ? supplierProfilePayload(data) : {}),
        commercialRegistrationNumber: data.commercialRegistrationNumber?.trim() || null,
        notifyOnSectorOpen: chosenIsClosed && !!data.notifyOnSectorOpen,
        companyType: typeMapping[userIntent] || 'Buyer',
      }
      await companyService.create(payload)
      const user = await authService.me()
      setUser(user)
      toast.success(
        t('companyOnboarding.companyRegisteredSuccessfullyPlease'),
      )
      navigate('/onboarding/verification')
    } catch (err) {
      toast.error(err?.problem?.detail || (t('companyOnboarding.failedToRegisterCompany')))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6">
      {/* ============================================================
          STEP PROGRESS TRACKER
          ============================================================ */}
      <div className="mb-10">
        <div className="flex items-center justify-between max-w-xl mx-auto relative">
          <div className="absolute top-1/2 inset-x-8 -translate-y-1/2 h-0.5 bg-slate-200 -z-10" />

          {/* Step 1: User Account */}
          <div className="flex flex-col items-center gap-1.5 bg-[#F4F7FB] px-2">
            <div className="w-9 h-9 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-xs shadow-sm">
              <CheckCircle2 size={18} />
            </div>
            <span className="text-[11px] font-bold text-emerald-700">
              {t('companyOnboarding.account')}
            </span>
          </div>

          {/* Step 2: Company Profile (Active) */}
          <div className="flex flex-col items-center gap-1.5 bg-[#F4F7FB] px-2">
            <div className="w-9 h-9 rounded-full bg-[#06245B] text-white flex items-center justify-center font-bold text-xs shadow-md ring-4 ring-[#00D9F5]/30">
              2
            </div>
            <span className="text-[11px] font-extrabold text-[#06245B]">
              {t('companyOnboarding.companyProfile')}
            </span>
          </div>

          {/* Step 3: Verification Documents */}
          <div className="flex flex-col items-center gap-1.5 bg-[#F4F7FB] px-2">
            <div className="w-9 h-9 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center font-bold text-xs">
              3
            </div>
            <span className="text-[11px] font-medium text-slate-400">
              {t('companyOnboarding.verification')}
            </span>
          </div>
        </div>
      </div>

      {/* ============================================================
          INTENT WELCOME BANNER
          ============================================================ */}
      <div className="bg-gradient-to-r from-[#06245B] via-[#0A3078] to-[#1266D6] rounded-3xl p-6 text-white mb-8 shadow-lg flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center shrink-0 border border-white/20">
          {userIntent === 'buyer' ? (
            <Factory size={28} className="text-[#00D9F5]" />
          ) : userIntent === 'supplier' ? (
            <Building2 size={28} className="text-[#00D9F5]" />
          ) : (
            <Layers size={28} className="text-[#00D9F5]" />
          )}
        </div>
        <div>
          <div className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-[#00D9F5] mb-1">
            <Sparkles size={13} />
            <span>
              {userIntent === 'buyer'
                ? t('companyOnboarding.factoryBuyerProfileSetup')
                : userIntent === 'supplier'
                ? t('companyOnboarding.supplierDistributorProfileSetup')
                : t('companyOnboarding.dualEnterpriseProfileSetup')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            {[
              { id: 'buyer', labelKey: 'companyOnboarding.intent.buyer' },
              { id: 'supplier', labelKey: 'companyOnboarding.intent.supplier' },
            ].map((intent) => (
              <button
                key={intent.id}
                type="button"
                onClick={() => {
                  setUserIntent(intent.id)
                  localStorage.setItem('dz_user_intent', intent.id)
                }}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all ${
                  userIntent === intent.id
                    ? 'bg-[#00D9F5] text-[#06245B] shadow-sm font-extrabold'
                    : 'bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {t(intent.labelKey)}
              </button>
            ))}
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold">
            {t('companyOnboarding.registerYourCompany')}
          </h1>
          <p className="text-xs text-slate-200 mt-1">
            {t('companyOnboarding.yourRegisterAndTax')}
          </p>
        </div>
      </div>

      {/* ============================================================
          MAIN ONBOARDING FORM
          ============================================================ */}
      <div className="bg-white rounded-3xl p-8 sm:p-10 border border-slate-200/80 shadow-xl">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
          {/* Section 1: Business Identity */}
          <div>
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-slate-100">
              <Building2 size={18} className="text-[#1266D6]" />
              <h2 className="text-base font-extrabold text-[#06245B]">
                {t('companyOnboarding.1CorporateIdentity')}
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <Input
                {...register('tradeName')}
                label={t('companyOnboarding.companyName')}
                placeholder={t('companyOnboarding.ahramChem')}
                error={errors.tradeName?.message}
                required
              />
              <Input
                {...register('legalName')}
                label={t('companyOnboarding.legalNameOptional')}
                hint={t('companyOnboarding.legalNameOptionalHint')}
                placeholder={t('companyOnboarding.alAhramIndustrialChemicals')}
                error={errors.legalName?.message}
              />
            </div>

            {/* Sector: from the sector table. Closed sectors are selectable and marked "coming soon". */}
            <div>
              <p className="text-sm font-medium text-[#1E293B] mb-2">
                {t('company.sector')} <span className="text-[#EF4444] ms-1">*</span>
              </p>
              {sectorsLoading ? (
                <p className="text-xs text-slate-400">{t('common.loading')}</p>
              ) : (
                <SectorCards sectors={sectors} value={currentSectorId} onChange={chooseSector} />
              )}
              {errors.sectorId && <p className="text-xs text-red-600 mt-1">{errors.sectorId.message}</p>}

              {chosenIsClosed && (
                <div className="mt-3 rounded-2xl border border-[#1266D6]/30 bg-[#EAF4FF] p-4" data-testid="closed-sector-consent">
                  <p className="text-sm text-[#06245B]">{t('companyOnboarding.closedSector.notice')}</p>
                  <label className="mt-3 flex items-start gap-2 text-sm text-[#06245B] cursor-pointer">
                    <input
                      type="checkbox"
                      {...register('notifyOnSectorOpen')}
                      className="mt-0.5 h-5 w-5 shrink-0 accent-[#1266D6]"
                    />
                    <span>
                      {t('companyOnboarding.closedSector.consent')}
                      <span className="block text-xs text-[#64748B] mt-0.5">{t('companyOnboarding.closedSector.consentHint')}</span>
                    </span>
                  </label>
                </div>
              )}
            </div>
          </div>

          {userIntent === 'supplier' && (
            <div>
              <div className="flex items-center gap-2 mb-1 pb-2 border-b border-slate-100">
                <Factory size={18} className="text-[#1266D6]" />
                <h2 className="text-base font-extrabold text-[#06245B]">{t('onboarding.supplier.title')}</h2>
              </div>
              <p className="text-sm text-[#64748B] mb-4">{t('onboarding.supplier.subtitle')}</p>
              <SupplierQuickProfile
                values={{ minimumOrder: watch('minimumOrder'), issuesInvoices: watch('issuesInvoices'), yearsActive: watch('yearsActive') }}
                onChange={(patch) => Object.entries(patch).forEach(([k, v]) => setValue(k, v, { shouldDirty: true, shouldValidate: true }))}
                errors={{ yearsActive: errors.yearsActive?.message }}
              />
            </div>
          )}

          {/* Section 2: Official Registration & Tax Identifiers */}
          <div>
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-slate-100">
              <FileText size={18} className="text-[#1266D6]" />
              <h2 className="text-base font-extrabold text-[#06245B]">
                {t('companyOnboarding.2LegalTaxCommercial')}
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Input
                {...register('commercialRegistrationNumber')}
                label={t('company.crOptional')}
                placeholder="123456"
                hint={t('company.crHint')}
                error={errors.commercialRegistrationNumber?.message}
              />
              <Input
                {...register('taxIdNumber')}
                label={t('company.taxIdOptional')}
                placeholder="987-654-321"
                hint={t('company.crHint')}
                error={errors.taxIdNumber?.message}
              />
            </div>
          </div>

          {/* Section 3: Head Office & Location */}
          <div>
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-slate-100">
              <MapPin size={18} className="text-[#1266D6]" />
              <h2 className="text-base font-extrabold text-[#06245B]">
                {t('companyOnboarding.3IndustrialAddressLocation')}
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              {/* Governorate dropdown */}
              <div className="flex flex-col gap-1.5 w-full">
                <label className="text-sm font-medium text-[#1E293B]">
                  {t('company.governorate')} <span className="text-[#EF4444] ms-1">*</span>
                </label>
                <select
                  {...register('governorate')}
                  className={`h-11 px-3 rounded-xl border text-sm bg-white ${errors.governorate ? 'border-red-400 ring-1 ring-red-300' : 'border-slate-300'}`}
                >
                  <option value="">{t('companyOnboarding.selectGovernorate')}</option>
                  {governorateOptions.map((g) => (
                    <option key={g.key} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
                {errors.governorate && (
                  <p className="text-xs text-red-600">{errors.governorate.message}</p>
                )}
              </div>
              <Input
                {...register('city')}
                label={t('company.city')}
                placeholder={t('companyOnboarding.10thOfRamadan')}
                error={errors.city?.message}
                required
              />
            </div>

            <Input
              {...register('addressLine1')}
              label={t('company.address')}
              placeholder={t('companyOnboarding.industrialZoneB3Block')}
              error={errors.addressLine1?.message}
              required
            />
          </div>

          {/* Section 4: Corporate Communications */}
          <div>
            <div className="flex items-center gap-2 mb-4 pb-2 border-b border-slate-100">
              <Mail size={18} className="text-[#1266D6]" />
              <h2 className="text-base font-extrabold text-[#06245B]">
                {t('companyOnboarding.4CorporateCommunications')}
              </h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 mb-4">
              <Input
                {...register('corporateEmail')}
                type="email"
                label={t('company.email')}
                placeholder="procurement@company.com"
                hint={user?.email ? t('companyOnboarding.prefilled') : undefined}
                startIcon={<Mail size={16} />}
                error={errors.corporateEmail?.message}
                required
              />
              <Input
                {...register('corporatePhone')}
                type="tel"
                label={t('company.phone')}
                placeholder="+20 15 xxx xxxx"
                hint={user?.phoneNumber ? t('companyOnboarding.prefilled') : undefined}
                startIcon={<Phone size={16} />}
                error={errors.corporatePhone?.message}
                required
              />
            </div>

            <Input
              {...register('website')}
              type="url"
              label={t('company.website')}
              placeholder="https://company.com"
              startIcon={<Globe size={16} />}
              error={errors.website?.message}
            />

            <div className="mt-4">
              <Textarea
                {...register('description')}
                label={t('company.description')}
                placeholder={t('companyOnboarding.overviewOfManufacturingCapacity')}
                rows={3}
              />
            </div>
          </div>

          {/* Submit Action */}
          <div className="pt-6 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-end gap-3">
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isLoading}
              className="w-full sm:w-auto font-bold shadow-lg shadow-cyan-500/25 px-8"
            >
              {t('companyOnboarding.saveProceedToDocuments')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

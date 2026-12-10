import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Building2,
  ShieldCheck,
  MapPin,
  Globe,
  Phone,
  Mail,
  FileText,
  Edit2,
  Check,
  X,
  ExternalLink,
  Users,
} from 'lucide-react'
import { companyService } from '../../shared/api/services/companyService'
import { useToast } from '../../hooks/useToast'
import { usePermissions } from '../../hooks/usePermissions'
import { useTranslation } from '../../hooks/useTranslation'
import { useSectorLabel } from '../../hooks/useLabels'
import Card, { CardHeader } from '../../components/ui/Card'
import Input from '../../components/ui/Input'
import Textarea from '../../components/ui/Textarea'
import Button from '../../components/ui/Button'
import Badge from '../../components/ui/Badge'
import { verificationStatusVariant, formatDate } from '../../utils/format'
import { useGovernorates } from '../../hooks/useGovernorates'
import { PageSpinner } from '../../components/ui/Spinner'
import CompanyMembersTab from './CompanyMembersTab'
import SupplierProfileFacts from '../../components/company/SupplierProfileFacts'
import CompanyPhotosCard from '../../components/company/CompanyPhotosCard'

const profileSchema = z.object({
  tradeName: z.string().min(1, 'Trade name is required'),
  city: z.string().min(1, 'City is required'),
  governorate: z.string().min(1, 'Governorate is required'),
  description: z.string().optional().nullable(),
  website: z.string().url('Enter a valid URL').optional().or(z.literal('')).nullable(),
  // Item 14 (suppliers): minimum order, invoices, founding year (years active is computed from it).
  minimumOrder: z.string().max(60, 'profile.edit.moqTooLong').optional().nullable(),
  issuesInvoices: z.enum(['', 'yes', 'no']).optional(),
  establishedYear: z
    .string()
    .optional()
    .refine((v) => !v || (/^\d{4}$/.test(v) && Number(v) >= 1900 && Number(v) <= new Date().getFullYear()), 'profile.edit.establishedYearInvalid'),
})

const toProfileRequest = (values) => ({
  ...values,
  minimumOrder: values.minimumOrder?.trim() || null,
  issuesInvoices: values.issuesInvoices === 'yes' ? true : values.issuesInvoices === 'no' ? false : null,
  establishedYear: values.establishedYear ? Number(values.establishedYear) : null,
})

export default function CompanySettingsPage() {
  const sectorLabel = useSectorLabel()
  const toast = useToast()
  const qc = useQueryClient()
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const { options: governorateOptions, normalize: normalizeGovernorate, label: govLabel } = useGovernorates(isAr)
  const { canEditCompanyProfile, hasCompany } = usePermissions()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeTab = searchParams.get('tab') || 'profile'
  const [editMode, setEditMode] = useState(false)

  const { data: company, isLoading: loadingCompany } = useQuery({
    queryKey: ['company', 'me'],
    queryFn: companyService.getMyCompany,
    enabled: hasCompany,
  })

  const { data: contactDetails, isLoading: loadingContact } = useQuery({
    queryKey: ['company', 'contact'],
    queryFn: companyService.getMyContactDetails,
    enabled: hasCompany,
  })

  const { data: verificationStatus } = useQuery({
    queryKey: ['company', 'verification'],
    queryFn: companyService.getVerificationStatus,
    enabled: hasCompany,
  })

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(profileSchema),
    values: company
      ? {
          tradeName: company.tradeName || '',
          city: company.city || '',
          governorate: normalizeGovernorate(company.governorate) || company.governorate || '',
          description: company.description || '',
          website: company.website || '',
          minimumOrder: company.profile?.minimumOrder || '',
          issuesInvoices: company.profile?.issuesInvoices === true ? 'yes' : company.profile?.issuesInvoices === false ? 'no' : '',
          establishedYear: company.profile?.establishedYear ? String(company.profile.establishedYear) : '',
        }
      : undefined,
  })

  const updateMutation = useMutation({
    mutationFn: (data) => companyService.updateMyCompany(data),
    onSuccess: () => {
      toast.success(t('companySettings.companyProfileUpdatedSuccessfully'))
      setEditMode(false)
      qc.invalidateQueries({ queryKey: ['company', 'me'] })
    },
    onError: (err) => {
      toast.error(err?.problem?.detail || (t('companySettings.failedToUpdateCompany')))
    },
  })

  const onSubmit = (values) => {
    updateMutation.mutate(toProfileRequest(values))
  }

  const cancelEdit = () => {
    reset()
    setEditMode(false)
  }

  if (loadingCompany || loadingContact) return <PageSpinner />

  if (!hasCompany) {
    return (
      <div className="max-w-2xl mx-auto py-16 text-center">
        <Building2 size={48} className="text-[#CBD5E1] mx-auto mb-4" />
        <h2 className="text-xl font-bold text-[#06245B] mb-2">
          {t('companySettings.noCompanyRegisteredYet')}
        </h2>
        <p className="text-sm text-[#64748B] mb-6">
          {t('companySettings.registerYourCompanyTo')}
        </p>
        <Button as={Link} to="/onboarding/company" variant="primary" size="md">
          {t('companySettings.registerNewCompany')}
        </Button>
      </div>
    )
  }

  const status = company?.verificationStatus || 'Pending'

  return (
    <div className="max-w-5xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h1 className="text-2xl font-bold text-[#06245B]">
              {company?.tradeName || company?.legalName}
            </h1>
            <Badge variant={verificationStatusVariant(status)} dot>
              {t(`verification.status.${status}`)}
            </Badge>
          </div>
          <p className="text-sm text-[#64748B]">
            {t('companySettings.manageEnterpriseCredentialsRegistered')}
          </p>
        </div>

        {activeTab === 'profile' && canEditCompanyProfile && !editMode && (
          <Button
            variant="outline"
            size="sm"
            icon={<Edit2 size={16} />}
            onClick={() => setEditMode(true)}
          >
            {t('companySettings.editProfile')}
          </Button>
        )}
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-2 pb-0">
        <button
          onClick={() => setSearchParams({ tab: 'profile' })}
          className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all ${
            activeTab === 'profile'
              ? 'border-[#1266D6] text-[#1266D6]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Building2 size={16} />
          <span>{t('companySettings.companyProfileLegal')}</span>
        </button>
        <button
          onClick={() => setSearchParams({ tab: 'members' })}
          className={`pb-3 px-4 text-sm font-bold border-b-2 flex items-center gap-2 transition-all ${
            activeTab === 'members'
              ? 'border-[#1266D6] text-[#1266D6]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users size={16} />
          <span>{t('companySettings.teamMembers')}</span>
        </button>
      </div>

      {activeTab === 'members' ? (
        <CompanyMembersTab />
      ) : (
        /* Grid: 2 Columns */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column (2 Cols): Commercial & Profile Details */}
        <div className="lg:col-span-2 space-y-6">
          {/* Card 1: Official Legal Identity (Immutable verified data) */}
          <Card>
            <CardHeader
              title={t('companySettings.legalDetails')}
              subtitle={
                t('companySettings.commercialRegisterAndTax')
              }
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-500 block mb-1">
                  {t('companySettings.legalRegisteredName')}
                </span>
                <span className="font-bold text-[#06245B]">
                  {company?.legalName || '—'}
                </span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-500 block mb-1">
                  {t('companySettings.industrySector')}
                </span>
                <span className="font-bold text-[#06245B]">
                  {sectorLabel(company?.industrySector) || '—'}
                </span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-500 block mb-1">
                  {t('companySettings.commercialRegistrationNo')}
                </span>
                <span className="font-mono font-bold text-[#06245B]">
                  {contactDetails?.commercialRegistrationNumber || '—'}
                </span>
              </div>

              <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                <span className="text-xs text-slate-500 block mb-1">
                  {t('companySettings.taxIdentificationNumber')}
                </span>
                <span className="font-mono font-bold text-[#06245B]">
                  {contactDetails?.taxIdNumber || '—'}
                </span>
              </div>
            </div>
          </Card>

          {/* Card 2: Business Profile (Editable) */}
          <Card>
            <CardHeader
              title={t('companySettings.commercialProfile')}
              subtitle={
                t('companySettings.publicTradeNameCompany')
              }
            />

            {editMode ? (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label={t('companySettings.tradeName2')}
                    error={errors.tradeName?.message}
                    {...register('tradeName')}
                    required
                  />

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('company.governorate')} <span className="text-rose-500">*</span>
                    </label>
                    <select
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1266D6] bg-white text-slate-800"
                      {...register('governorate')}
                    >
                      <option value="">{t('companyOnboarding.selectGovernorate')}</option>
                      {governorateOptions.map((g) => (
                        <option key={g.key} value={g.value}>
                          {g.label}
                        </option>
                      ))}
                    </select>
                    {errors.governorate && (
                      <p className="text-xs text-rose-500 mt-1">{errors.governorate.message}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label={t('companySettings.cityIndustrialZone')}
                    error={errors.city?.message}
                    {...register('city')}
                    required
                  />

                  <Input
                    label={t('company.website')}
                    placeholder="https://example.com"
                    error={errors.website?.message}
                    {...register('website')}
                  />
                </div>

                {company?.companyType === 'Supplier' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Input
                      label={t('profile.edit.moq')}
                      placeholder={t('profile.edit.moqPlaceholder')}
                      error={errors.minimumOrder?.message && t(errors.minimumOrder.message)}
                      {...register('minimumOrder')}
                    />
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1" htmlFor="issuesInvoices">
                        {t('profile.edit.invoices')}
                      </label>
                      <select
                        id="issuesInvoices"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#1266D6] bg-white text-slate-800"
                        {...register('issuesInvoices')}
                      >
                        <option value="">{t('profile.facts.notStated')}</option>
                        <option value="yes">{t('profile.facts.yes')}</option>
                        <option value="no">{t('profile.facts.no')}</option>
                      </select>
                    </div>
                    <Input
                      label={t('profile.edit.establishedYear')}
                      inputMode="numeric"
                      dir="ltr"
                      error={errors.establishedYear?.message && t(errors.establishedYear.message)}
                      {...register('establishedYear')}
                    />
                  </div>
                )}

                <Textarea
                  label={t('companySettings.companyOverviewCapabilities')}
                  rows={3}
                  error={errors.description?.message}
                  {...register('description')}
                />

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    icon={<X size={16} />}
                    onClick={cancelEdit}
                    disabled={updateMutation.isPending}
                  >
                    {t('common.cancel')}
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    icon={<Check size={16} />}
                    loading={updateMutation.isPending}
                  >
                    {t('companySettings.saveChanges')}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <span className="text-xs text-slate-500 block mb-1">
                      {t('companySettings.tradeName')}
                    </span>
                    <span className="font-semibold text-slate-800">
                      {company?.tradeName || '—'}
                    </span>
                  </div>

                  <div>
                    <span className="text-xs text-slate-500 block mb-1">
                      {t('companySettings.location')}
                    </span>
                    <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <MapPin size={14} className="text-[#1266D6]" />
                      {company?.city}, {govLabel(company?.governorate)}
                    </span>
                  </div>
                </div>

                <div>
                  <span className="text-xs text-slate-500 block mb-1">
                    {t('company.website')}
                  </span>
                  {company?.website ? (
                    <a
                      href={company.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#1266D6] hover:underline font-medium inline-flex items-center gap-1 text-xs"
                    >
                      <Globe size={13} />
                      {company.website}
                      <ExternalLink size={12} />
                    </a>
                  ) : (
                    <span className="text-slate-400">—</span>
                  )}
                </div>

                <div>
                  <span className="text-xs text-slate-500 block mb-1">
                    {t('companySettings.overview')}
                  </span>
                  <p className="text-xs text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                    {company?.description || (t('companySettings.noDescriptionProvided'))}
                  </p>
                </div>

                {company?.companyType === 'Supplier' && <SupplierProfileFacts profile={company.profile} />}
              </div>
            )}
          </Card>

          {/* Card 3: Logo and workshop photos (optional, public) */}
          {company?.companyType === 'Supplier' && <CompanyPhotosCard companyId={company.id} />}
        </div>

        {/* Right Column (1 Col): Contact, Address, & Verification Docs */}
        <div className="space-y-6">
          {/* Contact Details Card */}
          <Card>
            <CardHeader
              title={t('companySettings.contactAddress')}
            />
            <div className="space-y-3.5 text-xs">
              <div className="flex items-start gap-2.5">
                <Mail size={15} className="text-[#1266D6] shrink-0 mt-0.5" />
                <div>
                  <span className="text-slate-400 block">{t('companySettings.corporateEmail')}</span>
                  <span className="font-semibold text-slate-800">
                    {contactDetails?.corporateEmail || '—'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Phone size={15} className="text-[#1266D6] shrink-0 mt-0.5" />
                <div>
                  <span className="text-slate-400 block">{t('companySettings.corporatePhone')}</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {contactDetails?.corporatePhone || '—'}
                  </span>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <MapPin size={15} className="text-[#1266D6] shrink-0 mt-0.5" />
                <div>
                  <span className="text-slate-400 block">{t('companySettings.registeredAddress')}</span>
                  <span className="text-slate-800 font-medium">
                    {contactDetails?.addressLine1}
                    {contactDetails?.addressLine2 && `, ${contactDetails.addressLine2}`}
                    {contactDetails?.postalCode && ` (${contactDetails.postalCode})`}
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {/* Verification Documents Summary Card */}
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-[#06245B] text-sm">
                {t('companySettings.legalDocuments')}
              </h3>
              <Link
                to="/onboarding/verification"
                className="text-xs font-semibold text-[#1266D6] hover:underline"
              >
                {t('companySettings.manageDocs')}
              </Link>
            </div>

            <div className="space-y-2 text-xs">
              {verificationStatus?.documents && verificationStatus.documents.length > 0 ? (
                verificationStatus.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText size={14} className="text-[#1266D6] shrink-0" />
                      <span className="font-medium text-slate-800 truncate" title={doc.fileName}>
                        {doc.documentType}
                      </span>
                    </div>
                    <Badge variant="success" size="xs">
                      {t('verification.uploaded')}
                    </Badge>
                  </div>
                ))
              ) : (
                <p className="text-slate-400 text-xs py-2">
                  {t('companySettings.noDocumentsUploadedYet')}
                </p>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100">
              <Button
                as={Link}
                to="/onboarding/verification"
                variant="outline"
                size="sm"
                fullWidth
              >
                {t('companySettings.checkVerificationStatus')}
              </Button>
            </div>
          </Card>
        </div>
      </div>
      )}
    </div>
  )
}

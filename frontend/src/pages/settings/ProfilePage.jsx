import { useState, useEffect } from 'react'
import {
  Mail,
  Phone,
  Building2,
  Shield,
  User,
  Edit2,
  Check,
  ImagePlus,
  Trash2,
  Loader2,
} from 'lucide-react'
import { useAuthStore } from '../../store/authStore'
import { useTranslation } from '../../hooks/useTranslation'
import { useGovernorates } from '../../hooks/useGovernorates'
import { useEnumLabel } from '../../hooks/useLabels'
import { useToast } from '../../hooks/useToast'
import { authService } from '../../shared/api/services/authService'
import { Card, CardHeader } from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Avatar from '../../components/ui/Avatar'
import { useQueryClient } from '@tanstack/react-query'
import { verificationStatusVariant } from '../../utils/format'
import { normalizeEgyptianMobile } from '../../shared/validation/formSchemas'
import DemoFillButton from '../../components/common/DemoAutofill'

export default function ProfilePage() {
  const label = useEnumLabel()
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const { label: govLabel } = useGovernorates(isAr)
  const toast = useToast()
  const queryClient = useQueryClient()

  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)

  const [isEditing, setIsEditing] = useState(false)
  const [fullName, setFullName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [errors, setErrors] = useState({})
  const [avatarFile, setAvatarFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState('')

  useEffect(() => {
    if (!avatarFile) return
    const url = URL.createObjectURL(avatarFile)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [avatarFile])

  const resetAvatarDraft = () => {
    setAvatarFile(null)
    setPreview(null)
    setRemoveAvatar(false)
    setAvatarError('')
  }

  // Initialize form state when user changes or edit mode opens
  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '')
      setPhoneNumber(user.phoneNumber || '')
      setErrors({})
    }
  }, [user, isEditing])

  if (!user) {
    return (
      <div className="text-center py-16 text-[#64748B]">
        {t('profile.loadingProfile')}
      </div>
    )
  }

  const company = user.company

  const validate = () => {
    const errs = {}
    if (!fullName.trim()) {
      errs.fullName = t('profile.fullNameIsRequired')
    } else if (fullName.trim().length < 2 || fullName.trim().length > 150) {
      errs.fullName = t('profile.fullNameMustBe')
    }

    if (phoneNumber && phoneNumber.trim()) {
      if (phoneNumber.trim().length > 30 || !normalizeEgyptianMobile(phoneNumber)) {
        errs.phoneNumber = t('phone.invalid')
      }
    } else if (user?.phoneNumber) {
      // Once set, the mobile is required (accounts that never had one can still save).
      errs.phoneNumber = t('phone.cannotRemove')
    }

    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (!validate() || avatarError || isSaving) return

    setIsSaving(true)
    try {
      const data = {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim() ? normalizeEgyptianMobile(phoneNumber) : null,
      }
      const updatedProfile = avatarFile || removeAvatar
        ? await authService.updateProfileAvatar(data, avatarFile, removeAvatar)
        : await authService.updateProfile(data)

      // Update local auth store user
      if (useAuthStore.getState().user?.id !== user.id) return
      setUser(updatedProfile)
      queryClient.setQueryData(['company', 'members'], (members) => Array.isArray(members)
        ? members.map((member) => member.userId === updatedProfile.id
          ? { ...member, fullName: updatedProfile.fullName, phoneNumber: updatedProfile.phoneNumber, avatarUrl: updatedProfile.avatarUrl }
          : member)
        : members)
      resetAvatarDraft()

      toast.success(
        t('profile.profileUpdatedSuccessfully')
      )
      setIsEditing(false)
    } catch (err) {
      if (err?.validationErrors?.avatar) {
        setAvatarError(isAr ? t('profile.avatarRejected') : err.validationErrors.avatar.join(' '))
      }
      toast.error(
        err?.problem?.detail ||
          err?.message ||
          (t('profile.failedToUpdateProfile'))
      )
    } finally {
      setIsSaving(false)
    }
  }

  const handleCancel = () => {
    resetAvatarDraft()
    setFullName(user.fullName || '')
    setPhoneNumber(user.phoneNumber || '')
    setErrors({})
    setIsEditing(false)
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-[#06245B]">
          {t('profile.myProfile')}
        </h1>
      </div>

      {/* User Info Card */}
      <Card>
        <CardHeader
          title={t('profile.accountInformation')}
          action={
            !isEditing ? (
              <Button
                variant="ghost"
                size="xs"
                icon={<Edit2 size={14} />}
                onClick={() => setIsEditing(true)}
              >
                {t('companySettings.editProfile')}
              </Button>
            ) : null
          }
        />

        {!isEditing ? (
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar src={user.avatarUrl} name={user.fullName} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-lg font-semibold text-[#06245B] truncate">
                  {user.fullName}
                </p>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  {user.isSystemAdmin && (
                    <Badge variant="cyan" dot>
                      {t('profile.systemAdmin')}
                    </Badge>
                  )}
                  {company?.role && (
                    <Badge variant="navy">
                      {label('role', company.role)}
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[rgba(6,36,91,0.06)]">
              <div className="flex items-center gap-3 text-sm">
                <Mail size={16} className="text-[#64748B] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[#64748B] text-xs">
                    {t('profile.email')}
                  </p>
                  <p className="text-[#1E293B] font-medium truncate">{user.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm">
                <Phone size={16} className="text-[#64748B] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[#64748B] text-xs">
                    {t('phone.label')}
                  </p>
                  <p className="text-[#1E293B] font-medium" dir="ltr">
                    {user.phoneNumber || t('phone.notSet')}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Shield
                size={14}
                className={user.emailConfirmed ? 'text-[#10B981]' : 'text-[#F59E0B]'}
              />
              <span className="text-xs text-[#64748B]">
                {user.emailConfirmed
                  ? t('profile.emailVerified')
                  : t('profile.emailNotVerified')}
              </span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <DemoFillButton />
            <div className="flex flex-wrap items-center gap-3">
              <Avatar src={removeAvatar ? null : preview || user.avatarUrl} name={fullName} size="lg" />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-[#06245B] focus-within:ring-2 focus-within:ring-[#1266D6]">
                    <ImagePlus size={16} aria-hidden="true" />
                    {t('profile.choosePicture')}
                    <input type="file" className="sr-only" disabled={isSaving}
                      accept="image/jpeg,image/png,image/webp" aria-describedby="avatar-help"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (!file) return
                        if (!file.size || file.size > 5 * 1024 * 1024) {
                          setAvatarError(t('profile.chooseANonEmpty'))
                          return
                        }
                        setAvatarFile(file)
                        setRemoveAvatar(false)
                        setAvatarError('')
                      }} />
                  </label>
                  {(avatarFile || (user.avatarUrl && !removeAvatar) || avatarError) && (
                    <Button type="button" variant="outline" size="sm" disabled={isSaving}
                      icon={<Trash2 size={15} />} onClick={() => {
                        resetAvatarDraft()
                        if (!avatarFile && !avatarError) setRemoveAvatar(true)
                      }}>
                      {avatarFile || avatarError ? (t('profile.clearSelection')) : (t('profile.removePicture'))}
                    </Button>
                  )}
                  {removeAvatar && <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={resetAvatarDraft}>
                    {t('profile.undoRemoval')}
                  </Button>}
                </div>
                <p id="avatar-help" className="text-xs text-slate-500">
                  {t('profile.optionalJpegPngOr')}
                </p>
                {avatarError && <p role="alert" className="text-sm text-red-700">{avatarError}</p>}
              </div>
            </div>
            <Input
              label={t('profile.fullName')}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={errors.fullName}
              leftIcon={<User size={16} />}
              required
              disabled={isSaving}
              autoFocus
            />

            <Input
              label={t('phone.label')}
              type="tel"
              inputMode="tel"
              dir="ltr"
              placeholder={t('phone.placeholder')}
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              error={errors.phoneNumber}
              leftIcon={<Phone size={16} />}
              helperText={t('phone.hint')}
              disabled={isSaving}
            />

            <Input
              label={t('profile.emailAddressReadOnly')}
              type="email"
              value={user.email}
              leftIcon={<Mail size={16} />}
              disabled
              helperText={
                t('profile.emailCannotBeChanged')
              }
            />

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-[rgba(6,36,91,0.06)]">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCancel}
                disabled={isSaving}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isSaving}
                icon={isSaving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              >
                {isSaving
                  ? t('companyMembers.saving')
                  : t('profile.saveChanges')}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Company Summary */}
      {company && (
        <Card>
          <CardHeader
            title={t('profile.company')}
            action={
              <Badge variant={verificationStatusVariant(company.verificationStatus)} dot>
                {label('verification.status', company.verificationStatus)}
              </Badge>
            }
          />
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <Building2 size={16} className="text-[#64748B] shrink-0" />
              <div>
                <p className="text-[#64748B] text-xs">
                  {t('profile.tradeLegalName')}
                </p>
                <p className="text-[#1E293B] font-medium">
                  {company.tradeName || company.legalName}
                </p>
              </div>
            </div>

            <div className="flex gap-3 text-xs text-[#64748B] flex-wrap">
              {company.city && (
                <span>📍 {company.city}{company.governorate ? `, ${govLabel(company.governorate)}` : ''}</span>
              )}
              {company.canPerformCommercialActivities && (
                <span className="text-[#10B981] font-medium">
                  {t('profile.verifiedCommercialActivitiesEnabled')}
                </span>
              )}
            </div>
          </div>
        </Card>
      )}

      {!company && !user.isSystemAdmin && (
        <Card>
          <div className="text-center py-6">
            <Building2 size={40} className="text-[#CBD5E1] mx-auto mb-3" />
            <p className="text-[#64748B] text-sm">
              {t('profile.noCompanyRegisteredYet')}
            </p>
            <a
              href="/onboarding/company"
              className="mt-3 inline-block text-sm text-[#1266D6] hover:text-[#06245B] font-medium"
            >
              {t('profile.registerYourCompany')}
            </a>
          </div>
        </Card>
      )}

      {user.isSystemAdmin && (
        <Card>
          <div className="flex items-center gap-3 py-2">
            <div className="w-10 h-10 rounded-xl bg-[#06245B] flex items-center justify-center text-[#00D9F5]">
              <Shield size={20} />
            </div>
            <div>
              <p className="font-bold text-[#06245B]">
                {t('profile.platformAdministratorAccount')}
              </p>
              <p className="text-xs text-[#64748B]">
                {t('profile.thisAccountPossessesPlatform')}
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}

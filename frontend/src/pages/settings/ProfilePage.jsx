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
import { useToast } from '../../hooks/useToast'
import { authService } from '../../shared/api/services/authService'
import { Card, CardHeader } from '../../components/ui/Card'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Input from '../../components/ui/Input'
import Avatar from '../../components/ui/Avatar'
import { useQueryClient } from '@tanstack/react-query'
import { verificationStatusVariant } from '../../utils/format'
import { EGYPT_PHONE_REGEX } from '../../shared/validation/formSchemas'

export default function ProfilePage() {
  const { language } = useTranslation()
  const isAr = language === 'ar'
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
        {isAr ? 'جاري تحميل الملف الشخصي…' : 'Loading profile…'}
      </div>
    )
  }

  const company = user.company

  const validate = () => {
    const errs = {}
    if (!fullName.trim()) {
      errs.fullName = isAr ? 'الاسم الكامل مطلوب' : 'Full name is required'
    } else if (fullName.trim().length < 2 || fullName.trim().length > 150) {
      errs.fullName = isAr
        ? 'يجب أن يكون الاسم بين 2 و150 حرفاً'
        : 'Full name must be between 2 and 150 characters'
    }

    if (phoneNumber && phoneNumber.trim()) {
      const cleanPhone = phoneNumber.replace(/\s+/g, '')
      if (phoneNumber.trim().length > 30) {
        errs.phoneNumber = isAr
          ? 'رقم الهاتف يجب ألا يتجاوز 30 حرفاً'
          : 'Phone number must not exceed 30 characters'
      } else if (!EGYPT_PHONE_REGEX.test(cleanPhone)) {
        errs.phoneNumber = isAr
          ? 'يجب إدخال رقم هاتف مصري صحيح (مثال: 01012345678)'
          : 'Must be a valid Egyptian mobile number (e.g. 01012345678)'
      }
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
        phoneNumber: phoneNumber.trim() || null,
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
        isAr ? 'تم تحديث الملف الشخصي بنجاح' : 'Profile updated successfully'
      )
      setIsEditing(false)
    } catch (err) {
      if (err?.validationErrors?.avatar) {
        setAvatarError(isAr ? 'تعذر قبول الصورة. اختر صورة صالحة ضمن الحدود الموضحة.' : err.validationErrors.avatar.join(' '))
      }
      toast.error(
        err?.problem?.detail ||
          err?.message ||
          (isAr ? 'فشل تحديث الملف الشخصي' : 'Failed to update profile')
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
          {isAr ? 'الملف الشخصي' : 'My Profile'}
        </h1>
      </div>

      {/* User Info Card */}
      <Card>
        <CardHeader
          title={isAr ? 'بيانات الحساب الشخصي' : 'Account Information'}
          action={
            !isEditing ? (
              <Button
                variant="ghost"
                size="xs"
                icon={<Edit2 size={14} />}
                onClick={() => setIsEditing(true)}
              >
                {isAr ? 'تعديل البيانات' : 'Edit Profile'}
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
                      {isAr ? 'مدير النظام' : 'System Admin'}
                    </Badge>
                  )}
                  {company?.role && (
                    <Badge variant="navy">
                      {company.role === 'Admin'
                        ? isAr ? 'مسؤول الشركة' : 'Company Admin'
                        : company.role}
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
                    {isAr ? 'البريد الإلكتروني' : 'Email'}
                  </p>
                  <p className="text-[#1E293B] font-medium truncate">{user.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 text-sm">
                <Phone size={16} className="text-[#64748B] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[#64748B] text-xs">
                    {isAr ? 'رقم الهاتف' : 'Phone'}
                  </p>
                  <p className="text-[#1E293B] font-medium">
                    {user.phoneNumber || (isAr ? 'غير محدد' : 'Not set')}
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
                  ? isAr ? 'البريد الإلكتروني موثّق' : 'Email verified'
                  : isAr ? 'البريد الإلكتروني غير موثّق' : 'Email not verified'}
              </span>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Avatar src={removeAvatar ? null : preview || user.avatarUrl} name={fullName} size="lg" />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-[#06245B] focus-within:ring-2 focus-within:ring-[#1266D6]">
                    <ImagePlus size={16} aria-hidden="true" />
                    {isAr ? 'اختيار صورة' : 'Choose picture'}
                    <input type="file" className="sr-only" disabled={isSaving}
                      accept="image/jpeg,image/png,image/webp" aria-describedby="avatar-help"
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (!file) return
                        if (!file.size || file.size > 5 * 1024 * 1024) {
                          setAvatarError(isAr ? 'اختر صورة بحجم لا يتجاوز ٥ ميغابايت.' : 'Choose a non-empty image up to 5 MB.')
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
                      {avatarFile || avatarError ? (isAr ? 'إلغاء الاختيار' : 'Clear selection') : (isAr ? 'إزالة الصورة' : 'Remove picture')}
                    </Button>
                  )}
                  {removeAvatar && <Button type="button" variant="outline" size="sm" disabled={isSaving} onClick={resetAvatarDraft}>
                    {isAr ? 'تراجع' : 'Undo removal'}
                  </Button>}
                </div>
                <p id="avatar-help" className="text-xs text-slate-500">
                  {isAr ? 'اختياري · JPEG أو PNG أو WebP، حتى ٥ ميغابايت' : 'Optional · JPEG, PNG, or WebP, up to 5 MB'}
                </p>
                {avatarError && <p role="alert" className="text-sm text-red-700">{avatarError}</p>}
              </div>
            </div>
            <Input
              label={isAr ? 'الاسم الكامل' : 'Full Name'}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={errors.fullName}
              leftIcon={<User size={16} />}
              required
              disabled={isSaving}
              autoFocus
            />

            <Input
              label={isAr ? 'رقم الهاتف' : 'Phone Number'}
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              error={errors.phoneNumber}
              leftIcon={<Phone size={16} />}
              helperText={
                isAr
                  ? 'رقم هاتف مسؤول الاتصال بالشركة للتنسيق'
                  : 'Contact phone number for logistics and operational coordination'
              }
              disabled={isSaving}
            />

            <Input
              label={isAr ? 'البريد الإلكتروني (غير قابل للتعديل)' : 'Email Address (Read-only)'}
              type="email"
              value={user.email}
              leftIcon={<Mail size={16} />}
              disabled
              helperText={
                isAr
                  ? 'لا يمكن تغيير البريد الإلكتروني مباشرة لأسباب أمنية وتوثيقية'
                  : 'Email cannot be changed directly due to compliance and security policy'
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
                {isAr ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={isSaving}
                icon={isSaving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              >
                {isSaving
                  ? isAr ? 'جاري الحفظ…' : 'Saving…'
                  : isAr ? 'حفظ التعديلات' : 'Save Changes'}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Company Summary */}
      {company && (
        <Card>
          <CardHeader
            title={isAr ? 'الشركة المسجلة' : 'Company'}
            action={
              <Badge variant={verificationStatusVariant(company.verificationStatus)} dot>
                {company.verificationStatus}
              </Badge>
            }
          />
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <Building2 size={16} className="text-[#64748B] shrink-0" />
              <div>
                <p className="text-[#64748B] text-xs">
                  {isAr ? 'الاسم التجاري / القانوني' : 'Trade / Legal Name'}
                </p>
                <p className="text-[#1E293B] font-medium">
                  {company.tradeName || company.legalName}
                </p>
              </div>
            </div>

            <div className="flex gap-3 text-xs text-[#64748B] flex-wrap">
              {company.city && (
                <span>📍 {company.city}{company.governorate ? `, ${company.governorate}` : ''}</span>
              )}
              {company.canPerformCommercialActivities && (
                <span className="text-[#10B981] font-medium">
                  {isAr
                    ? '✓ موثقة — العمليات والصفقات التجارية مفعلة'
                    : '✓ Verified — Commercial activities enabled'}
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
              {isAr ? 'لا توجد شركة مسجلة حتى الآن' : 'No company registered yet'}
            </p>
            <a
              href="/onboarding/company"
              className="mt-3 inline-block text-sm text-[#1266D6] hover:text-[#06245B] font-medium"
            >
              {isAr ? 'تسجيل الشركة الآن ←' : 'Register your company →'}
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
                {isAr ? 'حساب مدير المنصة' : 'Platform Administrator Account'}
              </p>
              <p className="text-xs text-[#64748B]">
                {isAr
                  ? 'هذا الحساب يتمتع بصلاحيات رقابية وإدارية عليا لإدارة المنصة ولا يتطلب تسجيل كيان تجاري.'
                  : 'This account possesses platform-wide governance authority and does not require commercial enterprise registration.'}
              </p>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}

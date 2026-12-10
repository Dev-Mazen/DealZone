import { Phone, MapPin, Lock, MessageCircle } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import { useGovernorates } from '../../hooks/useGovernorates'
import Card, { CardHeader } from '../ui/Card'

/**
 * Plain wa.me link (no WhatsApp API, no cost) with a ready message in the user's language that names the PO.
 * Returns null when there is no valid international number.
 */
export function whatsAppLink(waNumber, message) {
  const digits = String(waNumber ?? '').replace(/\D/g, '')
  if (digits.length < 10) return null
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
}

function PartyContact({ party, title, showWhatsApp, message }) {
  const { t, language } = useTranslation()
  const { label: govLabel } = useGovernorates(language === 'ar')
  const link = showWhatsApp ? whatsAppLink(party.whatsAppNumber, message) : null
  const area = [party.city, govLabel(party.governorate)].filter(Boolean).join(t('common.listSeparator'))
  return (
    <div className="p-3 rounded-lg bg-[#F4F7FB] space-y-1.5 text-sm">
      <div className="text-xs text-[#64748B]">{title}</div>
      <div className="font-semibold text-[#06245B]">{party.companyName}</div>
      {party.legalName && party.legalName !== party.companyName && (
        <div className="text-xs text-[#475569]">{t('company.legalName')}: <span dir="auto">{party.legalName}</span></div>
      )}
      {area && <div className="text-[#475569]">{area}</div>}
      {party.mobile && (
        <div className="flex items-center gap-1.5">
          <Phone size={14} className="text-[#1266D6]" />
          <a href={`tel:${party.mobile}`} dir="ltr" className="text-[#1266D6] hover:underline">{party.mobile}</a>
        </div>
      )}
      {party.address && (
        <div className="flex items-start gap-1.5 text-[#475569]">
          <MapPin size={14} className="mt-0.5 shrink-0" />
          <span>{party.address}</span>
        </div>
      )}
      {link && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 mt-1 px-3 py-1.5 rounded-lg bg-[#25D366] text-white text-xs font-semibold hover:opacity-90"
        >
          <MessageCircle size={14} />
          {t('contact.whatsapp.button')}
        </a>
      )}
    </div>
  )
}

/** Both parties' contacts. The backend returns mobile/address only after both confirmed the PO (admin always). */
export default function DealContactCard({ contacts, dealNumber, viewer }) {
  const { t, isRtl } = useTranslation()
  if (!contacts) return null

  const number = contacts.purchaseOrderNumber || dealNumber
  const message = t('contact.whatsapp.message', { number })
  // A party talks to the other one; the admin sees both and can open either chat.
  const parties = viewer === 'buyer'
    ? [{ key: 'supplier', party: contacts.supplier, wa: true }]
    : viewer === 'supplier'
      ? [{ key: 'buyer', party: contacts.buyer, wa: true }]
      : [{ key: 'buyer', party: contacts.buyer, wa: true }, { key: 'supplier', party: contacts.supplier, wa: true }]

  return (
    <Card>
      <CardHeader title={t('contact.title')} />
      <div className="space-y-3" dir={isRtl ? 'rtl' : 'ltr'}>
        {!contacts.unlocked && (
          <p className="flex items-start gap-1.5 text-xs text-[#64748B]">
            <Lock size={14} className="shrink-0 mt-0.5" />
            {t('contact.locked')}
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {parties.map(({ key, party, wa }) => (
            <PartyContact key={key} party={party} title={t(`order.party.${key}`)} showWhatsApp={wa && contacts.unlocked} message={message} />
          ))}
        </div>
      </div>
    </Card>
  )
}

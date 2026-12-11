import { BadgeCheck, FileText, CheckCircle2, Scale, ClipboardList } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'

/**
 * Illustrative product mockups used instead of photos on the public pages.
 * All text comes from i18n (AR/EN), layout uses logical properties so it flips with RTL.
 * The figures are SAMPLE values, always labelled as an example (never real suppliers or prices).
 */

const FRAME = 'relative w-full h-full overflow-hidden bg-gradient-to-br from-[#EAF4FF] to-[#F4F7FB] flex items-center justify-center p-3'

function SampleTag() {
  const { t } = useTranslation()
  return (
    <span className="absolute top-2 end-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-[#64748B] border border-slate-200">
      {t('mockup.sample')}
    </span>
  )
}

const SAMPLE_QUOTES = [
  { id: 'a', price: 42, delivery: 3, deposit: 30, best: true },
  { id: 'b', price: 45, delivery: 2, deposit: 20 },
]

export function RfqMockup() {
  const { t } = useTranslation()
  return (
    <div className={FRAME} data-testid="mockup-rfq">
      <SampleTag />
      <div className="w-full max-w-[17rem] rounded-lg bg-white shadow-md border border-slate-200 p-2.5 mt-3">
        <div className="flex items-center gap-1.5">
          <ClipboardList size={16} className="text-[#1266D6]" aria-hidden="true" />
          <span className="text-xs font-bold text-[#06245B]">{t('landing.v2.mock.rfq')}</span>
          <span className="ms-auto rounded bg-[#EAF4FF] px-1.5 py-0.5 text-[10px] font-bold text-[#06245B]">{t('landing.v2.mock.rfqSector')}</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {[t('landing.v2.mock.type'), t('landing.v2.mock.gsm'), t('landing.v2.mock.qty')].map((chip) => (
            <span key={chip} className="rounded-md bg-[#F4F7FB] px-2 py-1 text-[10px] font-bold text-[#06245B]">{chip}</span>
          ))}
        </div>
        <div className="mt-2 rounded-md bg-[#06245B] py-1 text-center text-[11px] font-bold text-[#00D9F5]">
          {t('landing.v2.mock.send')}
        </div>
      </div>
    </div>
  )
}

export function QuotesMockup() {
  const { t } = useTranslation()
  return (
    <div className={FRAME} data-testid="mockup-quotes">
      <SampleTag />
      <div className="w-full max-w-[19rem] space-y-1.5 pt-3">
        {SAMPLE_QUOTES.map((q) => (
          <div
            key={q.id}
            className={`rounded-lg bg-white px-2.5 py-1.5 shadow-sm border ${q.best ? 'border-[#1266D6] ring-1 ring-[#1266D6]/30' : 'border-slate-200'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <BadgeCheck size={14} className="text-[#1266D6] shrink-0" aria-hidden="true" />
                <span className="truncate text-xs font-bold text-[#06245B]">
                  {t('mockup.supplier')} {q.id.toUpperCase()}
                </span>
              </div>
              {q.best && (
                <span className="rounded-full bg-[#00D9F5]/20 px-2 py-0.5 text-[10px] font-bold text-[#06245B] shrink-0">
                  {t('mockup.bestPrice')}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center justify-between text-[11px] text-[#64748B]">
              <span className="font-extrabold text-sm text-[#06245B]">
                {q.price} <span className="text-[10px] font-semibold">{t('mockup.perMetre')}</span>
              </span>
              <span>{t('mockup.deliveryDays').replace('{n}', q.delivery)}</span>
              <span>{t('mockup.depositPct').replace('{n}', q.deposit)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function PurchaseOrderMockup() {
  const { t } = useTranslation()
  return (
    <div className={FRAME} data-testid="mockup-po">
      <SampleTag />
      <div className="w-full max-w-[17rem] rounded-lg bg-white shadow-md border border-slate-200 p-2.5 mt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <FileText size={16} className="text-[#1266D6]" aria-hidden="true" />
            <span className="text-xs font-bold text-[#06245B]">{t('mockup.purchaseOrder')}</span>
          </div>
          <span dir="ltr" className="rounded bg-[#EAF4FF] px-1.5 py-0.5 text-[11px] font-extrabold text-[#06245B]">DZ-0001</span>
        </div>
        <div className="mt-2 space-y-1" aria-hidden="true">
          <div className="h-1 w-full rounded bg-slate-200" />
          <div className="h-1 w-3/4 rounded bg-slate-200" />
        </div>
        <div className="mt-2 space-y-1">
          {['buyer', 'supplier'].map((side) => (
            <div key={side} className="flex items-center gap-1.5 rounded-md bg-[#F4F7FB] px-2 py-1">
              <CheckCircle2 size={14} className="text-[#10B981] shrink-0" aria-hidden="true" />
              <span className="text-[11px] font-semibold text-[#06245B]">{t(`mockup.confirmed.${side}`)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

const FLOW = [
  { id: 'rfq', icon: ClipboardList },
  { id: 'quotes', icon: Scale },
  { id: 'po', icon: FileText },
]

// Workshop photo behind the flow steps (same placeholder photo set as SITE_IMAGES; see docs/IMAGES_TODO.md).
const FLOW_PHOTO = { src: '/images/gallery-workshops.webp', width: 1280, height: 853 }

export function FlowMockup() {
  const { t } = useTranslation()
  return (
    <div
      className="relative w-full h-full overflow-hidden bg-[#06245B] flex items-center justify-center p-3"
      data-testid="mockup-flow"
    >
      <img
        src={FLOW_PHOTO.src}
        width={FLOW_PHOTO.width}
        height={FLOW_PHOTO.height}
        alt=""
        aria-hidden="true"
        loading="lazy"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-br from-[#06245B]/75 via-[#06245B]/45 to-[#1266D6]/55" aria-hidden="true" />
      <ol className="relative w-full max-w-sm space-y-2.5 pb-16">
        {FLOW.map(({ id, icon: Icon }, i) => (
          <li key={id} className="flex items-center gap-3 rounded-2xl bg-white/95 p-3 shadow-lg">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#1266D6]">
              <Icon size={18} aria-hidden="true" />
            </span>
            <span className="text-sm font-bold text-[#06245B]">{t(`mockup.flow.${id}`)}</span>
            <span className="ms-auto text-xs font-black text-[#00D9F5]">{String(i + 1).padStart(2, '0')}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export const SITE_MOCKUPS = {
  'mockup-rfq': RfqMockup,
  'mockup-quotes': QuotesMockup,
  'mockup-po': PurchaseOrderMockup,
  'mockup-flow': FlowMockup,
}

import { Link } from 'react-router-dom'
import { ShieldCheck, FileText } from 'lucide-react'
import { useTranslation } from '../../hooks/useTranslation'
import { ROUTES } from '../../constants/routes'
import { LEGAL_SECTIONS } from './legalSections'

/** Body text: one line per paragraph; lines starting with "• " become a list. */
function SectionBody({ text }) {
  const blocks = []
  for (const line of text.split('\n')) {
    if (line.startsWith('• ')) {
      const last = blocks[blocks.length - 1]
      if (last?.type === 'list') last.items.push(line.slice(2))
      else blocks.push({ type: 'list', items: [line.slice(2)] })
    } else if (line.trim()) {
      blocks.push({ type: 'p', text: line })
    }
  }
  return blocks.map((b, i) =>
    b.type === 'list' ? (
      <ul key={i} className="list-disc ps-5 space-y-1.5 my-2">
        {b.items.map((item, j) => <li key={j}>{item}</li>)}
      </ul>
    ) : (
      <p key={i} className="my-2">{b.text}</p>
    ),
  )
}

export default function LegalPage({ page }) {
  const { t } = useTranslation()
  const sections = LEGAL_SECTIONS[page]
  const Icon = page === 'privacy' ? ShieldCheck : FileText
  const other = page === 'privacy'
    ? { to: ROUTES.TERMS, label: t('legal.seeAlsoTerms') }
    : { to: ROUTES.PRIVACY, label: t('legal.seeAlsoPrivacy') }

  return (
    <article className="max-w-3xl mx-auto bg-white rounded-3xl border border-slate-200 shadow-sm p-6 sm:p-10">
      <header className="flex items-start gap-4 mb-6">
        <div className="w-12 h-12 shrink-0 rounded-2xl bg-[#EAF4FF] text-[#1266D6] flex items-center justify-center">
          <Icon size={24} aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#06245B]">{t(`legal.${page}.title`)}</h1>
          <p className="text-xs text-[#64748B] mt-1">{t('legal.lastUpdated')}</p>
        </div>
      </header>

      <nav aria-label={t(`legal.${page}.title`)} className="mb-8 rounded-2xl bg-[#F4F7FB] p-4">
        <ol className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm list-decimal ps-5 text-[#1266D6]">
          {sections.map((id) => (
            <li key={id}><a href={`#${id}`} className="hover:underline">{t(`legal.${page}.${id}.title`)}</a></li>
          ))}
        </ol>
      </nav>

      <div className="text-[15px] leading-7 text-slate-700">
        {sections.map((id, i) => (
          <section key={id} id={id} className="scroll-mt-24 mb-6">
            <h2 className="text-lg font-bold text-[#06245B] mb-1">{i + 1}. {t(`legal.${page}.${id}.title`)}</h2>
            <SectionBody text={t(`legal.${page}.${id}.body`)} />
          </section>
        ))}
      </div>

      <footer className="mt-8 pt-6 border-t border-slate-100 flex flex-wrap justify-between gap-3 text-sm text-[#64748B]">
        <span>{t('legal.contact')}</span>
        <Link to={other.to} className="text-[#1266D6] font-semibold hover:text-[#06245B]">{other.label}</Link>
      </footer>
    </article>
  )
}

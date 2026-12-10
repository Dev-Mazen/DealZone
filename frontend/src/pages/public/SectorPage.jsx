import { Link, useParams } from 'react-router-dom'
import { Layers, CheckCircle2 } from 'lucide-react'
import Button from '../../components/ui/Button'
import { ComingSoonBadge } from '../../components/sector/ClosedSectorPanel'
import SectorRegisterButtons from '../../components/sector/SectorRegisterButtons'
import { useSectors } from '../../hooks/useSectors'
import { useTranslation } from '../../hooks/useTranslation'
import { ROUTES } from '../../constants/routes'

/**
 * Public page of one sector (/sectors/:code). For a closed sector it says what is coming and offers
 * «register as a buyer / supplier». It has no form: nothing is collected before the visitor has an account.
 */
export default function SectorPage() {
  const { code } = useParams()
  const { t } = useTranslation()
  const { sectors, isLoading } = useSectors()
  const sector = sectors.find((s) => s.code?.toLowerCase() === String(code || '').toLowerCase())

  if (isLoading) return null

  if (!sector) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center space-y-4" data-testid="sector-not-found">
        <p className="text-slate-600">{t('sectorPage.notFound')}</p>
        <Link to={ROUTES.HOME}><Button size="sm" variant="outline">{t('sectorPage.back')}</Button></Link>
      </div>
    )
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-12 sm:py-16 space-y-8" data-testid="sector-page">
      <div className="text-center space-y-3">
        <div className="mx-auto w-14 h-14 rounded-2xl bg-[#EAF4FF] text-[#1266D6] flex items-center justify-center">
          <Layers size={26} />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#06245B]">
          {sector.name} {!sector.isOpen && <ComingSoonBadge className="ms-1 align-middle" />}
        </h1>
        <p className="text-slate-600">
          {t(sector.isOpen ? 'sectorPage.openLead' : 'sectorPage.lead', { sector: sector.name })}
        </p>
      </div>

      {sector.isOpen ? (
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link to={ROUTES.SUPPLIERS}><Button size="sm" className="w-full sm:w-auto">{t('sectorPage.browseSuppliers')}</Button></Link>
          <Link to={ROUTES.MARKETPLACE}><Button size="sm" variant="outline" className="w-full sm:w-auto">{t('sectorPage.browseMarketplace')}</Button></Link>
        </div>
      ) : (
        <>
          <section className="bg-white rounded-3xl border border-slate-200/80 p-6 space-y-3">
            <h2 className="font-bold text-[#06245B]">{t('sectorPage.whatsComing')}</h2>
            <ul className="space-y-2">
              {[1, 2, 3].map((n) => (
                <li key={n} className="flex items-start gap-2 text-sm text-slate-700">
                  <CheckCircle2 size={18} className="text-[#1266D6] mt-0.5 shrink-0" />
                  <span>{t(`sectorPage.coming.${n}`)}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="text-center space-y-4">
            <p className="text-sm text-slate-600">{t('sectorPage.registerHint')}</p>
            <SectorRegisterButtons sector={sector} />
          </section>
        </>
      )}
    </div>
  )
}

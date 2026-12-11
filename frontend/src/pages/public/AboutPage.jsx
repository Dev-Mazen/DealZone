import { Link } from 'react-router-dom'
import {
  ShieldCheck,
  Building2,
  Factory,
  FileText,
  Gavel,
  Truck,
  Search,
  CheckCircle2,
  ArrowRight,
  TrendingUp,
  Scale,
  Sparkles,
  Layers,
  MapPin,
  Users,
  Globe,
} from 'lucide-react'
import Button from '../../components/ui/Button'
import { useTranslation } from '../../hooks/useTranslation'
import { useSectors } from '../../hooks/useSectors'
import Logo from '../../components/common/Logo'
import Footer from '../../components/layout/Footer'
import { useFeatureFlags, FEATURES } from '../../hooks/useFeatureFlags'
import { howItWorksSteps } from '../../components/public/howItWorks'
import SiteImage from '../../components/public/SiteImage'

export default function AboutPage() {
  const { language, t } = useTranslation()
  const isAr = language === 'ar'
  const showCatalog = useFeatureFlags().isEnabled(FEATURES.PRODUCT_CATALOG)

  const marketPainPoints = [
    {
      title: t('about.pain.discovery.title'),
      desc: t('about.pain.discovery.desc'),
    },
    {
      title: t('about.nonStandardSpecifications'),
      desc: t('about.lackOfStandardizedTechnical'),
    },
    {
      title: t('about.opaqueVolatilePricing'),
      desc: t('about.unstructuredManualNegotiationsPrevent'),
    },
    {
      title: t('about.fulfillmentLogisticsRisk'),
      desc: t('about.pain.delivery'),
    },
  ]

  const strategicPillars = [
    {
      icon: ShieldCheck,
      title: t('about.everySupplierVerified'),
      desc: t('about.weVerifyEverySupplier'),
      bullets: [t('about.verified.b1'), t('about.verified.b2'), t('about.verified.b3')],
    },
    {
      icon: FileText,
      title: t('about.structuredRfqQuotations'),
      desc: t('about.formalProcurementSystemWith'),
      bullets: [t('about.rfq.b1'), t('about.rfq.b2'), t('about.rfq.b3')],
    },
    {
      icon: Scale,
      title: t('about.po.title'),
      desc: t('about.po.desc'),
      bullets: [t('about.po.b1'), t('about.po.b2'), t('about.po.b3')],
    },
    {
      icon: Truck,
      title: t('about.followUpUntilDelivery'),
      desc: t('about.theSupplierHandlesShipping'),
      bullets: [t('about.follow.b1'), t('about.follow.b2'), t('about.follow.b3')],
    },
  ]

  // Sector availability comes from the sector table: the admin opens a sector and this list follows, with no code change.
  const { sectors: sectorRows } = useSectors()
  const sectors = sectorRows.map((sec) => ({ id: sec.id, label: sec.name, open: sec.isOpen }))

  return (
    <div className="min-h-screen bg-[#F4F7FB] selection:bg-[#00D9F5]/20 selection:text-[#06245B]">
      {/* ============================================================
          HERO SECTION — WITH REAL IMAGE BACKGROUND
          ============================================================ */}
      <section className="relative overflow-hidden min-h-[70vh] flex items-center text-white">
        {/* Background image */}
        <div className="absolute inset-0 z-0">
          <SiteImage name="workshop" alt={t('image.alt.workshop')} className="w-full h-full object-cover object-center" eager />
          <div className="absolute inset-0 bg-gradient-to-br from-[#06245B]/95 via-[#0A3078]/90 to-[#1266D6]/85" />
        </div>

        <div className="max-w-6xl mx-auto text-center relative z-10 pt-24 pb-28 px-4 sm:px-6">
          

          <h1 className="text-3xl sm:text-5xl md:text-6xl font-extrabold tracking-tight mb-6 leading-[1.15]">
            {isAr ? (
              <>
                {t('about.title.a')} <span className="text-[#00D9F5]">{t('about.title.b')}</span>
                <br />
                {t('about.title.c')}
              </>
            ) : (
              <>
                {t('about.title.a')}
                <br />
                <span className="text-[#00D9F5]">{t('about.title.b')}</span> {t('about.title.c')}
              </>
            )}
          </h1>

          <p className="text-base sm:text-xl text-slate-100 max-w-3xl mx-auto leading-relaxed mb-10">
            {t('about.hero.body')}
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button
              as={Link}
              to="/register"
              variant="primary"
              size="lg"
              className="w-full sm:w-auto font-bold shadow-lg shadow-cyan-500/20"
              iconEnd={<ArrowRight size={20} className="rtl:rotate-180" />}
            >
              {t('about.joinOurIndustrialNetwork')}
            </Button>
            {showCatalog && (
              <Button
                as={Link}
                to="/marketplace"
                variant="outline-white"
                size="lg"
                className="w-full sm:w-auto text-base"
              >
                {t('about.exploreCatalog')}
              </Button>
            )}
          </div>
        </div>

        {/* soft wave into the next section (same as the landing hero) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 60"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 z-10 h-8 w-full text-white sm:h-12"
        >
          <path fill="currentColor" d="M0 60V28C240 0 480 0 720 22s480 30 720 6v32z" />
        </svg>
      </section>

      {/* ============================================================
          THE CORE PROBLEM
          ============================================================ */}
      <section className="py-20 bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="text-[#1266D6] font-bold text-xs uppercase tracking-widest mb-2">
              {t('about.theIndustryChallenge')}
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#06245B] tracking-tight mb-4">
              {t('about.whyEgyptSIndustrial')}
            </h2>
            <p className="text-slate-600 text-base leading-relaxed">
              {t('about.historicallyManufacturingHubsAcross')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {marketPainPoints.map((item, idx) => (
              <div
                key={idx}
                className="bg-[#F8FAFC] rounded-2xl p-6 border border-slate-200/80 hover:border-[#1266D6] hover:shadow-md transition-all duration-200"
              >
                <div className="text-[#EF4444] font-black text-xl mb-3">0{idx + 1}</div>
                <h3 className="text-base font-bold text-[#06245B] mb-2">{item.title}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          STRATEGIC PILLARS WITH IMAGE
          ============================================================ */}
      <section className="py-20 bg-[#F4F7FB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <div className="text-[#1266D6] font-bold text-xs uppercase tracking-widest mb-2">
              {t('about.architecturalPillars')}
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#06245B] tracking-tight mb-4">
              {t('about.theFourPillarsOf')}
            </h2>
            <p className="text-slate-600 text-base leading-relaxed">
              {t('about.principles.body')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {strategicPillars.map((pillar, idx) => {
              const Icon = pillar.icon
              return (
                <div
                  key={idx}
                  className="bg-white rounded-3xl p-8 border border-slate-200/80 shadow-xs hover:shadow-xl hover:-translate-y-1 transition-all duration-300"
                >
                  <div className="w-14 h-14 rounded-2xl bg-[#EAF4FF] text-[#1266D6] flex items-center justify-center mb-6 shadow-xs">
                    <Icon size={28} />
                  </div>
                  <h3 className="text-xl font-bold text-[#06245B] mb-3">{pillar.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed mb-6">{pillar.desc}</p>
                  <div className="pt-4 border-t border-slate-100 space-y-2">
                    {pillar.bullets.map((bullet, bIdx) => (
                      <div key={bIdx} className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                        <CheckCircle2 size={15} className="text-[#10B981] shrink-0" />
                        <span>{bullet}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* ============================================================
          HOW IT WORKS — IMAGE SPLIT SECTION
          ============================================================ */}
      <section className="py-20 bg-white border-t border-slate-200 overflow-hidden">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            {/* Image side */}
            <div className="relative rounded-3xl overflow-hidden shadow-2xl aspect-[4/5] sm:aspect-[4/3] order-2 lg:order-1">
              <SiteImage name="mockup-flow" alt={t('how.heading')} className="w-full h-full" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#06245B]/70 via-transparent to-transparent" />
              <div className="absolute bottom-6 left-6 right-6">
                <div className="bg-white/95 backdrop-blur-sm rounded-2xl p-4 shadow-xl">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#EAF4FF] flex items-center justify-center shrink-0">
                      <Truck size={18} className="text-[#1266D6]" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-[#06245B]">
                        {t('about.stepByStepOrder')}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t('about.untilItReachesYou')}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Text side */}
            <div className="order-1 lg:order-2">
              <div className="text-[#1266D6] font-bold text-xs uppercase tracking-widest mb-3">
                {t('about.howItWorks')}
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#06245B] tracking-tight mb-6">
                {t('how.heading')}
              </h2>
              <div className="space-y-6">
                {howItWorksSteps(t).map((st) => ({ ...st, desc: st.short })).map((item, i) => (
                  <div key={i} className="flex gap-4">
                    <div className="text-2xl font-black text-[#00D9F5] leading-none w-8 shrink-0 mt-1">
                      {item.step}
                    </div>
                    <div>
                      <h4 className="font-bold text-[#06245B] mb-1">{item.title}</h4>
                      <p className="text-sm text-slate-600">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-8">
                <Button as={Link} to="/register" variant="primary" size="md" iconEnd={<ArrowRight size={18} />}>
                  {t('about.getStartedFree')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          DUAL B2B ECOSYSTEM (BUYERS VS SUPPLIERS)
          ============================================================ */}
      <section className="py-20 bg-[#F4F7FB]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-3xl mx-auto mb-16">
            <h2 className="text-3xl sm:text-4xl font-extrabold text-[#06245B] tracking-tight mb-4">
              {t('about.empoweringBothSidesOf')}
            </h2>
            <p className="text-slate-600 text-base leading-relaxed">
              {t('about.tailoredOperationalWorkflowsEngineered')}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
            {/* Buyers card with image */}
            <div className="bg-white rounded-3xl overflow-hidden border border-slate-200/90 shadow-sm hover:shadow-xl transition-all duration-300">
              <div className="relative h-48 overflow-hidden">
                <SiteImage name="rfq" alt={t('image.alt.rfq')} className="w-full h-full object-cover object-center" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#06245B]/80 via-[#06245B]/20 to-transparent" />
                <div className="absolute bottom-4 left-6">
                  <div className="w-12 h-12 rounded-2xl bg-[#06245B] text-white flex items-center justify-center shadow-md">
                    <Factory size={24} />
                  </div>
                </div>
              </div>
              <div className="p-8">
                <h3 className="text-2xl font-extrabold text-[#06245B] mb-3">
                  {t('about.forIndustrialManufacturersBuyers')}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">
                  {t('about.buyers.body')}
                </p>
                <ul className="space-y-3 text-xs sm:text-sm font-semibold text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
                    <span>{t('about.publishCustomRfqsWith')}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
                    <span>{t('about.receiveAndCompareLine')}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
                    <span>{t('about.buyers.b3')}</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Suppliers card with image */}
            <div className="bg-white rounded-3xl overflow-hidden border border-slate-200/90 shadow-sm hover:shadow-xl transition-all duration-300">
              <div className="relative h-48 overflow-hidden">
                <SiteImage name="suppliers" alt={t('image.alt.suppliers')} className="w-full h-full object-cover object-center" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1266D6]/80 via-[#1266D6]/20 to-transparent" />
                <div className="absolute bottom-4 left-6">
                  <div className="w-12 h-12 rounded-2xl bg-[#00D9F5] text-[#06245B] flex items-center justify-center shadow-md">
                    <Building2 size={24} />
                  </div>
                </div>
              </div>
              <div className="p-8">
                <h3 className="text-2xl font-extrabold text-[#06245B] mb-3">
                  {t('about.forRawMaterialSuppliers')}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed mb-6">
                  {t('about.growYourFactoryCustomer')}
                </p>
                <ul className="space-y-3 text-xs sm:text-sm font-semibold text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
                    <span>{t('about.directAccessToVerified')}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
                    <span>{t('about.structuredProposalSubmissionAnd')}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-[#10B981] shrink-0" />
                    <span>{t('about.buildAVerifiedCounterparty')}</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTORS — WHAT WE SERVE AND WHERE WE START
          ============================================================ */}
      <section className="py-20 bg-white border-t border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <div className="text-[#1266D6] font-bold text-xs uppercase tracking-widest mb-2">
                {t('admin.sectors.nav')}
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-[#06245B] tracking-tight mb-4">
                {t('about.sectorsHeading')}
              </h2>
              <p className="text-slate-600 text-sm leading-relaxed mb-6">
                {t('about.rfqsBuiltOnThe')}
              </p>
              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F4F7FB] border border-slate-200/80">
                  <MapPin size={20} className="text-[#1266D6] mt-0.5 shrink-0" />
                  <h4 className="text-xs font-bold text-[#06245B]">
                    {t('about.availableInEveryGovernorate')}
                  </h4>
                </div>
                <div className="flex items-start gap-3 p-3 rounded-xl bg-[#F4F7FB] border border-slate-200/80">
                  <Layers size={20} className="text-[#00D9F5] mt-0.5 shrink-0" />
                  <h4 className="text-xs font-bold text-[#06245B]">
                    {t('about.pricesInEgyptianPounds')}
                  </h4>
                </div>
              </div>
            </div>

            <div className="bg-[#F4F7FB] rounded-3xl p-8 border border-slate-200/80 shadow-md">
              <div className="space-y-3">
                {sectors.map((sector) => (
                  <div
                    key={sector.id}
                    className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-slate-200/80"
                  >
                    <span className="text-sm font-bold text-[#06245B]">{sector.label}</span>
                    <span
                      className={
                        sector.open
                          ? 'text-xs font-semibold px-3 py-1 rounded-full bg-[#EAF4FF] text-[#1266D6]'
                          : 'text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-[#64748B]'
                      }
                    >
                      {sector.open
                        ? (t('about.openNow'))
                        : (t('about.notOpenYet'))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          BOTTOM CALL TO ACTION
          ============================================================ */}
      <section className="py-20 sm:py-24 bg-gradient-to-br from-[#041A44] via-[#06245B] to-[#1266D6] text-white relative overflow-hidden">
        {/* Same background language as the landing hero: cyan/blue glows over a faint grid */}
        <div aria-hidden="true" className="absolute -top-32 -end-32 h-96 w-96 rounded-full bg-[#00D9F5]/20 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-40 -start-24 h-96 w-96 rounded-full bg-[#1266D6]/40 blur-3xl" />
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />
        <div className="max-w-4xl mx-auto text-center px-4 relative z-10">
          <Logo size="xl" variant="white" link={false} className="justify-center mb-8" />
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white mb-6 tracking-tight">
            {t('about.readyToElevateYour')}
          </h2>
          <p className="text-base sm:text-xl text-slate-200 mb-10 max-w-2xl mx-auto leading-relaxed">
            {t('about.registerYourCompanyIn')}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <Button
              as={Link}
              to="/register"
              variant="primary"
              size="lg"
              className="w-full sm:w-auto text-base font-bold shadow-xl shadow-cyan-500/25"
              iconEnd={<ArrowRight size={20} className="rtl:rotate-180" />}
            >
              {t('about.registerYourCompanyNow')}
            </Button>
            {showCatalog && (
              <Button
                as={Link}
                to="/marketplace"
                variant="outline-white"
                size="lg"
                className="w-full sm:w-auto text-base"
              >
                {t('about.browseCatalog')}
              </Button>
            )}
          </div>
        </div>
      </section>

      <Footer />
    </div>
  )
}

import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ShieldCheck,
  Package,
  CheckCircle2,
  FileText,
  Truck,
  Layers,
  MapPin,
  BadgeCheck,
  ChevronDown,
  Wallet,
  Landmark,
  Banknote,
  TrendingDown,
  Scale,
  ShoppingBag,
  Factory,
  Sparkles,
  ClipboardList,
} from 'lucide-react'
import Button from '../../components/ui/Button'
import { useTranslation } from '../../hooks/useTranslation'
import Footer from '../../components/layout/Footer'
import EntranceAnimation from '../../components/animations/EntranceAnimation'
import { howItWorksSteps } from '../../components/public/howItWorks'
import SiteImage from '../../components/public/SiteImage'
import { useSectors } from '../../hooks/useSectors'
import { ComingSoonBadge } from '../../components/sector/ClosedSectorPanel'
import { ROUTES } from '../../constants/routes'

const FAQ_IDS = ['free', 'sectors', 'verify', 'money', 'geo']

function SectionHeader({ eyebrow, title, subtitle, light = false }) {
  return (
    <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
      {eyebrow && (
        <span
          className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1 text-xs font-bold tracking-wide mb-4 ${
            light ? 'bg-white/10 text-[#00D9F5] border border-white/15' : 'bg-[#EAF4FF] text-[#1266D6]'
          }`}
        >
          <Sparkles size={14} aria-hidden="true" />
          {eyebrow}
        </span>
      )}
      <h2
        className={`text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight ${
          light ? 'text-white' : 'text-[#06245B]'
        }`}
      >
        {title}
      </h2>
      {subtitle && (
        <p className={`mt-4 text-base sm:text-lg leading-relaxed ${light ? 'text-slate-200' : 'text-slate-600'}`}>
          {subtitle}
        </p>
      )}
    </div>
  )
}

/** Hero visual: real fabric photo with two floating product cards. Figures are samples, always labelled as an example. */
function HeroVisual({ tx }) {
  const quotes = [
    { id: 'a', price: 42, days: 3, best: true },
    { id: 'b', price: 45, days: 2 },
    { id: 'c', price: 47, days: 4 },
  ]
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div aria-hidden="true" className="absolute -inset-6 rounded-[2.5rem] bg-[#00D9F5]/20 blur-3xl" />

      <div className="relative aspect-[4/5] sm:aspect-[5/5] overflow-hidden rounded-[2rem] border border-white/20 shadow-2xl shadow-black/30">
        <SiteImage
          name="workshop"
          alt={tx('image.alt.workshop')}
          eager
          className="h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#06245B]/70 via-transparent to-[#06245B]/10" />
        <span className="absolute top-4 start-4 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-bold text-[#64748B]">
          {tx('mockup.sample')}
        </span>
      </div>

      {/* RFQ card */}
      <div className="absolute -top-4 -end-2 sm:-end-8 w-56 animate-dz-float rounded-2xl bg-white p-3.5 shadow-2xl shadow-[#06245B]/30 border border-slate-100">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF4FF] text-[#1266D6]">
            <ClipboardList size={16} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#06245B] truncate">{tx('landing.v2.mock.rfq')}</p>
            <p className="text-[10px] text-[#64748B]">{tx('landing.v2.mock.rfqSector')}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {[tx('landing.v2.mock.type'), tx('landing.v2.mock.gsm'), tx('landing.v2.mock.qty')].map((chip) => (
            <span key={chip} className="rounded-md bg-[#F4F7FB] px-2 py-1 text-[10px] font-bold text-[#06245B]">
              {chip}
            </span>
          ))}
        </div>
      </div>

      {/* Quotes card */}
      <div className="absolute -bottom-6 -start-2 sm:-start-8 w-64 animate-dz-float-slow rounded-2xl bg-white p-3.5 shadow-2xl shadow-[#06245B]/30 border border-slate-100">
        <p className="mb-2 text-xs font-extrabold text-[#06245B]">{tx('landing.v2.mock.quotes')}</p>
        <div className="space-y-1.5">
          {quotes.map((q) => (
            <div
              key={q.id}
              className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] border ${
                q.best ? 'border-[#1266D6] bg-[#EAF4FF]' : 'border-slate-200 bg-white'
              }`}
            >
              <span className="flex items-center gap-1 font-bold text-[#06245B] min-w-0">
                <BadgeCheck size={13} className="text-[#1266D6] shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {tx('mockup.supplier')} {q.id.toUpperCase()}
                </span>
              </span>
              <span className="font-extrabold text-[#06245B] whitespace-nowrap">
                {q.price} <span className="text-[9px] font-semibold text-[#64748B]">{tx('mockup.perMetre')}</span>
              </span>
              {q.best && (
                <span className="rounded-full bg-[#00D9F5]/30 px-1.5 py-0.5 text-[9px] font-extrabold text-[#06245B] whitespace-nowrap">
                  {tx('mockup.bestPrice')}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export default function LandingPage() {
  const { t: tx } = useTranslation()
  const { sectors } = useSectors()

  const strip = [
    { id: 'buyer', icon: ShoppingBag, dark: false, items: [[TrendingDown, 'landing.v2.strip.b1'], [Scale, 'landing.v2.strip.b2']] },
    { id: 'supplier', icon: Factory, dark: true, items: [[ClipboardList, 'landing.v2.strip.s1'], [MapPin, 'landing.v2.strip.s2']] },
  ]

  const features = [
    { icon: ShieldCheck, title: tx('landing.verifiedSuppliers'), desc: tx('about.weVerifyEverySupplier') },
    { icon: Package, title: tx('landing.sectorSpecificSpecs'), desc: tx('about.rfqsBuiltOnThe') },
    { icon: FileText, title: tx('landing.structuredRfqWorkflows'), desc: tx('landing.formalRfqWorkflowTo') },
    { icon: Truck, title: tx('about.followUpUntilDelivery'), desc: tx('about.theSupplierHandlesShipping') },
  ]

  // Same steps as the about page. Only the RFQ photo is a real photo; the other two steps use illustrative mockups.
  const STEP_IMAGES = ['mockup-rfq', 'mockup-quotes', 'mockup-po']
  const steps = howItWorksSteps(tx).map((st, i) => ({ ...st, image: STEP_IMAGES[i] }))

  const payMethods = [
    { icon: Wallet, label: tx('landing.v2.pay.instapay') },
    { icon: Landmark, label: tx('landing.v2.pay.transfer') },
    { icon: FileText, label: tx('landing.v2.pay.cheque') },
    { icon: Banknote, label: tx('landing.v2.pay.cash') },
  ]

  const audiences = [
    {
      id: 'buyer',
      icon: ShoppingBag,
      dark: false,
      items: ['b1', 'b2', 'b3', 'b4'],
    },
    {
      id: 'supplier',
      icon: Factory,
      dark: true,
      items: ['s1', 's2', 's3', 's4'],
    },
  ]

  return (
    <div className="min-h-screen bg-[#F4F7FB] selection:bg-[#00D9F5]/20 selection:text-[#06245B]">
      {/* ============================================================
          HERO — split layout: message + CTAs, real photo with product cards
          ============================================================ */}
      <section className="relative overflow-hidden text-white bg-gradient-to-br from-[#041A44] via-[#06245B] to-[#1266D6]">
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

        <div className="container relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-16 pb-24 sm:pt-20 sm:pb-28 lg:pt-24">
          <div className="grid grid-cols-1 lg:grid-cols-2 items-center gap-16 lg:gap-12">
            <div className="text-center lg:text-start">
              <h1 className=" text-4xl sm:text-5xl xl:text-6xl font-extrabold tracking-tight leading-[1.15]">
                {tx('landing.v2.h1.a')}
                <br />
                <span className="bg-gradient-to-r from-[#00D9F5] to-[#7BE9FF] bg-clip-text text-transparent">
                  {tx('landing.v2.h1.b')}
                </span>
              </h1>

              <p className="mt-6 text-base sm:text-xl text-slate-200 max-w-xl mx-auto lg:mx-0 leading-relaxed">
                {tx('landing.hero.body')}
              </p>

              <div className="mt-9 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
                <Button
                  as={Link}
                  to={ROUTES.REGISTER}
                  variant="primary"
                  size="lg"
                  className="w-full sm:w-auto text-base font-bold shadow-lg shadow-cyan-500/30"
                  iconEnd={<ArrowRight size={20} className="rtl:rotate-180" />}
                >
                  {tx('landing.v2.aud.buyer.cta')}
                </Button>
                <Button
                  as={Link}
                  to={ROUTES.REGISTER}
                  variant="outline-white"
                  size="lg"
                  className="w-full sm:w-auto text-base"
                >
                  {tx('landing.v2.aud.supplier.cta')}
                </Button>
              </div>

              <ul className="mt-10 flex flex-wrap items-center justify-center lg:justify-start gap-x-6 gap-y-3 text-xs sm:text-sm text-slate-200">
                {[
                  tx('landing.freeRegistrationOnboarding'),
                  tx('landing.everySupplierIsVerified2'),
                  tx('landing.trust.po'),
                ].map((label) => (
                  <li key={label} className="flex items-center gap-2">
                    <CheckCircle2 size={18} className="text-[#00D9F5] shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <HeroVisual tx={tx} />
          </div>
        </div>

        {/* soft wave into the next section */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 60"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 h-8 w-full text-[#F4F7FB] sm:h-12"
        >
          <path fill="currentColor" d="M0 60V28C240 0 480 0 720 22s480 30 720 6v32z" />
        </svg>
      </section>

      {/* ============================================================
          TRUST STRIP — true statements only (no invented numbers)
          ============================================================ */}
      <section className="relative -mt-2 pb-4">
        <div className="container mx-auto max-w-6xl px-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {strip.map(({ id, icon: GroupIcon, dark, items }, i) => (
              <EntranceAnimation key={id} direction="up" delay={i * 100} className="h-full">
                <div
                  className={`h-full rounded-3xl p-5 shadow-lg ${
                    dark ? 'bg-[#06245B] text-white' : 'bg-white border border-slate-200 text-[#06245B]'
                  }`}
                >
                  <div className="mb-4 flex items-center gap-2 text-sm font-extrabold">
                    <GroupIcon size={18} className={dark ? 'text-[#00D9F5]' : 'text-[#1266D6]'} aria-hidden="true" />
                    {tx(`landing.v2.aud.${id}.title`)}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {items.map(([Icon, key]) => (
                      <div
                        key={key}
                        className={`flex items-center gap-3 rounded-2xl p-3 ${dark ? 'bg-white/10' : 'bg-[#F4F7FB]'}`}
                      >
                        <Icon size={20} className={`shrink-0 ${dark ? 'text-[#00D9F5]' : 'text-[#1266D6]'}`} aria-hidden="true" />
                        <p className="text-sm font-bold leading-snug">{tx(key)}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </EntranceAnimation>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          SECTORS — from the sector table; closed ones show "Coming soon"
          ============================================================ */}
      {sectors.length > 0 && (
        <section className="py-20 sm:py-24">
          <div className="container mx-auto max-w-6xl px-4">
            <SectionHeader
              title={tx('sector.landing.title')}
              subtitle={tx('sector.landing.subtitle')}
            />
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {sectors.map((sec, i) => (
                <li key={sec.id}>
                  <EntranceAnimation direction="up" delay={i * 90} className="h-full">
                    <Link
                      to={ROUTES.SECTOR(sec.code)}
                      data-testid={`sector-card-${sec.code}`}
                      className={`group relative flex h-full flex-col rounded-3xl border p-6 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${
                        sec.isOpen
                          ? 'border-[#1266D6]/30 bg-white shadow-md hover:border-[#1266D6]'
                          : 'border-slate-200 bg-white/60 hover:border-slate-300'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span
                          className={`flex h-12 w-12 items-center justify-center rounded-2xl ${
                            sec.isOpen ? 'bg-gradient-to-br from-[#1266D6] to-[#06245B] text-white' : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          <Layers size={22} aria-hidden="true" />
                        </span>
                        {sec.isOpen ? (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                            {tx('landing.v2.sector.open')}
                          </span>
                        ) : (
                          <ComingSoonBadge />
                        )}
                      </div>
                      <h3 className="mt-5 text-lg font-extrabold text-[#06245B]">{sec.name}</h3>
                      <span className="mt-auto pt-5 inline-flex items-center gap-1.5 text-sm font-bold text-[#1266D6]">
                        {tx('landing.v2.sector.explore')}
                        <ArrowRight
                          size={16}
                          className="transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
                          aria-hidden="true"
                        />
                      </span>
                    </Link>
                  </EntranceAnimation>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* ============================================================
          HOW IT WORKS
          ============================================================ */}
      <section id="how-it-works" className="scroll-mt-20 border-y border-slate-200 bg-white py-20 sm:py-24">
        <div className="container mx-auto max-w-6xl px-4">
          <SectionHeader
            title={tx('landing.howIndustrialProcurementWorks')}
            subtitle={tx('landing.aTransparentProcurementCycle')}
          />

          <ol className="relative grid grid-cols-1 gap-8 md:grid-cols-3">
            <div
              aria-hidden="true"
              className="absolute top-[7.5rem] start-[16%] end-[16%] hidden border-t-2 border-dashed border-[#1266D6]/25 md:block"
            />
            {steps.map((st, i) => (
              <li key={st.id} className="relative">
                <EntranceAnimation direction="up" delay={i * 120} className="h-full">
                  <div className="group h-full overflow-hidden rounded-3xl border border-slate-200 bg-[#F8FAFC] transition-all duration-300 hover:-translate-y-1 hover:border-[#1266D6] hover:shadow-xl">
                    <div className="relative aspect-video overflow-hidden">
                      <SiteImage
                        name={st.image}
                        alt={st.title}
                        className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
                      />
                      {!st.image?.startsWith('mockup') && (
                        <div className="absolute inset-0 bg-gradient-to-t from-[#06245B]/50 to-transparent" />
                      )}
                    </div>
                    <div className="relative p-6 pt-8">
                      <span className="absolute -top-5 start-6 flex h-10 min-w-10 items-center justify-center rounded-xl bg-[#06245B] px-2 text-sm font-black text-[#00D9F5] shadow-lg ring-4 ring-[#F8FAFC]">
                        {st.step}
                      </span>
                      <h3 className="mb-2 text-lg font-extrabold text-[#06245B]">{st.title}</h3>
                      <p className="text-sm leading-relaxed text-slate-600">{st.desc}</p>
                    </div>
                  </div>
                </EntranceAnimation>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ============================================================
          WHY DEALZONE — photo + feature cards
          ============================================================ */}
      <section className="py-20 sm:py-24">
        <div className="container mx-auto max-w-6xl px-4">
          <SectionHeader
            title={tx('landing.whyChooseDealzone')}
            subtitle={tx('landing.enterpriseDigitalProcurementInfrastructure')}
          />

          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-5">
            <EntranceAnimation direction="up" className="lg:col-span-2">
              <div className="relative h-full min-h-[22rem] overflow-hidden rounded-3xl shadow-xl">
                <SiteImage
                  name="suppliers"
                  alt={tx('image.alt.suppliers')}
                  className="absolute inset-0 h-full w-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#06245B]/60 via-transparent to-transparent" />
                <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/50 bg-white/95 p-4 shadow-lg backdrop-blur-sm">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF4FF] text-[#1266D6]">
                      <BadgeCheck size={20} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-[#06245B]">{tx('landing.verifiedSuppliersOnly')}</p>
                      <p className="text-xs text-slate-500">{tx('landing.everySupplierIsVerified')}</p>
                    </div>
                  </div>
                </div>
              </div>
            </EntranceAnimation>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:col-span-3">
              {features.map(({ icon: Icon, title, desc }, i) => (
                <EntranceAnimation key={title} direction="up" delay={i * 100} className="h-full">
                  <div className="h-full rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#1266D6]/40 hover:shadow-xl">
                    <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1266D6] to-[#06245B] text-white">
                      <Icon size={22} aria-hidden="true" />
                    </span>
                    <h3 className="mb-2 text-base font-extrabold text-[#06245B]">{title}</h3>
                    <p className="text-sm leading-relaxed text-slate-600">{desc}</p>
                  </div>
                </EntranceAnimation>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ============================================================
          MONEY — we record, we never hold the money
          ============================================================ */}
      <section className="relative overflow-hidden bg-[#06245B] py-20 text-white sm:py-24">
        <div aria-hidden="true" className="absolute -top-24 start-1/3 h-72 w-72 rounded-full bg-[#00D9F5]/15 blur-3xl" />
        <div className="container relative mx-auto max-w-6xl px-4">
          <div className="grid items-center gap-12 lg:grid-cols-2">
            <EntranceAnimation direction="up">
              <h2 className="text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                {tx('landing.v2.money.title')}
              </h2>
              <p className="mt-5 text-base leading-relaxed text-slate-200 sm:text-lg">{tx('landing.v2.money.body')}</p>
            </EntranceAnimation>

            <EntranceAnimation direction="up" delay={120}>
              <div className="grid grid-cols-2 gap-4">
                {payMethods.map(({ icon: Icon, label }) => (
                  <div
                    key={label}
                    className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00D9F5]/15 text-[#00D9F5]">
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="text-sm font-bold">{label}</span>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-xs text-slate-300">{tx('landing.v2.money.note')}</p>
            </EntranceAnimation>
          </div>
        </div>
      </section>

      {/* ============================================================
          AUDIENCES — buyers and suppliers
          ============================================================ */}
      <section className="py-20 sm:py-24">
        <div className="container mx-auto max-w-6xl px-4">
          <SectionHeader title={tx('landing.v2.aud.title')} subtitle={tx('landing.v2.aud.subtitle')} />
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {audiences.map(({ id, icon: Icon, dark, items }, i) => (
              <EntranceAnimation key={id} direction="up" delay={i * 120} className="h-full">
                <div
                  className={`flex h-full flex-col rounded-3xl p-8 shadow-lg ${
                    dark
                      ? 'bg-gradient-to-br from-[#06245B] to-[#1266D6] text-white'
                      : 'border border-slate-200 bg-white text-[#06245B]'
                  }`}
                >
                  <span
                    className={`mb-5 flex h-12 w-12 items-center justify-center rounded-2xl ${
                      dark ? 'bg-white/15 text-[#00D9F5]' : 'bg-[#EAF4FF] text-[#1266D6]'
                    }`}
                  >
                    <Icon size={24} aria-hidden="true" />
                  </span>
                  <h3 className="text-2xl font-extrabold">{tx(`landing.v2.aud.${id}.title`)}</h3>
                  <ul className="mt-5 space-y-3">
                    {items.map((k) => (
                      <li key={k} className="flex items-start gap-3 text-sm sm:text-base">
                        <CheckCircle2
                          size={20}
                          className={`mt-0.5 shrink-0 ${dark ? 'text-[#00D9F5]' : 'text-[#1266D6]'}`}
                          aria-hidden="true"
                        />
                        <span className={dark ? 'text-slate-100' : 'text-slate-700'}>{tx(`landing.v2.aud.${k}`)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-8 pt-2">
                    <Button
                      as={Link}
                      to={ROUTES.REGISTER}
                      variant={dark ? 'primary' : 'secondary'}
                      size="lg"
                      className="w-full sm:w-auto"
                      iconEnd={<ArrowRight size={18} className="rtl:rotate-180" />}
                    >
                      {tx(`landing.v2.aud.${id}.cta`)}
                    </Button>
                  </div>
                </div>
              </EntranceAnimation>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          GALLERY — real photos of the materials
          ============================================================ */}
      <section className="overflow-hidden bg-white py-16 border-y border-slate-200">
        <div className="container mx-auto max-w-6xl px-4">
          <p className="mb-8 text-center text-xs font-bold uppercase tracking-widest text-[#64748B]">
            {tx('landing.gallery.title')}
          </p>
          <div className="grid grid-cols-3 gap-3 sm:gap-5">
            {['fabrics', 'yarns', 'workshops'].map((k, i) => (
              <EntranceAnimation key={k} direction="up" delay={i * 100}>
                <figure className="group relative aspect-[4/5] overflow-hidden rounded-2xl border border-slate-200 shadow-sm sm:rounded-3xl">
                  <SiteImage
                    name={k}
                    alt={tx(`image.gallery.${k}`)}
                    label={tx(`image.gallery.${k}`)}
                    className="h-full w-full object-cover object-center transition-transform duration-700 group-hover:scale-105"
                  />
                  <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#06245B]/80 to-transparent p-3 pt-10 text-xs font-bold text-white sm:p-4 sm:text-sm">
                    {tx(`image.gallery.${k}`)}
                  </figcaption>
                </figure>
              </EntranceAnimation>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          FAQ
          ============================================================ */}
      <section className="py-20 sm:py-24">
        <div className="container mx-auto max-w-3xl px-4">
          <SectionHeader title={tx('landing.v2.faq.title')} />
          <div className="space-y-3">
            {FAQ_IDS.map((id) => (
              <details
                key={id}
                className="group rounded-2xl border border-slate-200 bg-white shadow-sm transition-shadow open:border-[#1266D6]/40 open:shadow-md"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 p-5 text-start text-base font-bold text-[#06245B] [&::-webkit-details-marker]:hidden">
                  {tx(`landing.v2.faq.${id}.q`)}
                  <ChevronDown
                    size={20}
                    className="shrink-0 text-[#1266D6] transition-transform duration-300 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="px-5 pb-5 text-sm leading-relaxed text-slate-600 sm:text-base">
                  {tx(`landing.v2.faq.${id}.a`)}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ============================================================
          FINAL CTA
          ============================================================ */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#041A44] via-[#06245B] to-[#1266D6] py-20 text-white sm:py-24">
        <div aria-hidden="true" className="absolute -top-20 -end-20 h-80 w-80 rounded-full bg-[#00D9F5]/20 blur-3xl" />
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />
        <div className="container relative z-10 mx-auto max-w-4xl px-4 text-center">
          <EntranceAnimation direction="up">
            <p className="mb-4 text-sm font-bold uppercase tracking-widest text-[#00D9F5]">
              {tx('landing.v2.cta.slogan')}
            </p>
            <h2 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl md:text-5xl">
              {tx('landing.readyToStreamlineYour')}
            </h2>
            <p className="mx-auto mb-10 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-xl">
              {tx('about.registerYourCompanyIn')}
            </p>
            <div className="flex flex-col items-center justify-center gap-4 sm:flex-row">
              <Button
                as={Link}
                to={ROUTES.REGISTER}
                variant="primary"
                size="lg"
                className="w-full text-base font-bold shadow-xl shadow-cyan-500/30 sm:w-auto"
                iconEnd={<ArrowRight size={20} className="rtl:rotate-180" />}
              >
                {tx('about.registerYourCompanyNow')}
              </Button>
              <Button
                as={Link}
                to={ROUTES.LOGIN}
                variant="outline-white"
                size="lg"
                className="w-full text-base sm:w-auto"
              >
                {tx('landing.signInToYour')}
              </Button>
            </div>
          </EntranceAnimation>
        </div>
      </section>

      <Footer />
    </div>
  )
}

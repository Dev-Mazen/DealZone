/**
 * P2 A-02: one list of "how it works" steps for the landing and about pages, matching the real flow:
 * RFQ → quotes → selection → numbered PO (DZ-xxxx) confirmed by both → deposit → delivery → balance → rating.
 * The supplier ships; DealZone records each step and never holds the money.
 */
export const HOW_IT_WORKS_STEPS = ['rfq', 'quotes', 'po']

export function howItWorksSteps(t) {
  return HOW_IT_WORKS_STEPS.map((id, i) => ({
    id,
    step: String(i + 1).padStart(2, '0'),
    title: t(`how.${id}.title`),
    desc: t(`how.${id}.desc`),
    short: t(`how.${id}.short`),
  }))
}

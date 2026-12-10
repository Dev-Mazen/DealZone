import { describe, it, expect } from 'vitest'
import { statusMeta, rfqStatusOf } from './statusLabels'
import { translations } from '../hooks/useTranslation'

describe('RFQ display statuses for demand waiting on a closed sector', () => {
  it('uses the backend display status when there is one, the stored status otherwise', () => {
    expect(rfqStatusOf({ status: 'Published', displayStatus: 'WaitingForSector' })).toBe('WaitingForSector')
    expect(rfqStatusOf({ status: 'Published' })).toBe('Published')
  })

  it.each([
    ['WaitingForSector', 'Waiting for the sector to open', 'مستني فتح القطاع'],
    ['WaitingForConfirmation', 'Sector open: confirm you still need it', 'القطاع اتفتح: أكّد إنك لسه محتاجه'],
  ])('%s has a label in both languages', (status, en, ar) => {
    expect(statusMeta('rfq', status, false).label).toBe(en)
    expect(statusMeta('rfq', status, true).label).toBe(ar)
    expect(statusMeta('rfq', status, false).variant).not.toBe('navy')
    expect(translations.en[`status.rfq.${status}`]).toBe(en)
    expect(translations.ar[`status.rfq.${status}`]).toBe(ar)
  })
})

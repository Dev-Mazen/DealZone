import { describe, it, expect } from 'vitest'
import { pickCurrentOffer } from './offerService'

describe('pickCurrentOffer (supplier "my offer" card shows only when an offer exists)', () => {
  it('returns null for an empty list, so no empty card and the submit button stays visible', () => {
    expect(pickCurrentOffer([])).toBeNull()
    expect(pickCurrentOffer(null)).toBeNull()
    expect(pickCurrentOffer({ items: [] })).toBeNull()
  })

  it('prefers the active offer over superseded/withdrawn revisions', () => {
    const list = [{ id: 'a', status: 'Superseded' }, { id: 'b', status: 'Submitted' }]
    expect(pickCurrentOffer(list).id).toBe('b')
  })

  it('falls back to the first offer when all are inactive', () => {
    expect(pickCurrentOffer([{ id: 'w', status: 'Withdrawn' }]).id).toBe('w')
  })
})

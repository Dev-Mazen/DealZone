import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

// P2 T-06: a stored governorate (old free text, English or Arabic) is shown through useGovernorates().label,
// so it follows the page language. This guard fails if a page prints one raw again.
const RAW = /\{\s*[\w?.]*\.(?:governorate|deliveryGovernorate|supplierGovernorate)\s*\}|\$\{\s*[\w?.]*\.(?:governorate|supplierGovernorate)\s*\}/

function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? walk(p) : /\.jsx$/.test(p) && !/\.test\./.test(p) ? [p] : []
  })
}

describe('governorate display (T-06)', () => {
  it('no page prints a stored governorate without useGovernorates().label', () => {
    const offenders = walk(join(process.cwd(), 'src'))
      .filter((p) => RAW.test(readFileSync(p, 'utf8')))
      .map((p) => p.replace(process.cwd(), ''))
    expect(offenders).toEqual([])
  })
})

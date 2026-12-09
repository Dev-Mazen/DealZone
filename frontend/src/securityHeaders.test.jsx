import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// P2 S-05: the site's own pages get security headers on the host (vercel.json). Azure equivalent: docs/SECURITY_TODO.md section 7.
const config = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8'))
const all = config.headers.find((h) => h.source === '/(.*)')
const header = (name) => all?.headers.find((h) => h.key === name)?.value

describe('vercel.json security headers', () => {
  it('applies to every path', () => expect(all).toBeTruthy())

  it.each(['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security'])(
    'sets %s', (name) => expect(header(name)).toBeTruthy())

  it('CSP allows no inline or remote scripts and no framing', () => {
    const csp = header('Content-Security-Policy')
    const script = csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src'))
    expect(script).toBe("script-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
  })

  it('every font host in index.html is allowed by the CSP', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    const csp = header('Content-Security-Policy')
    for (const host of html.match(/https:\/\/fonts\.[a-z.]+/g) || []) expect(csp).toContain(host)
  })

  it('keeps the long cache on hashed assets', () => {
    expect(config.headers.find((h) => h.source === '/assets/(.*)')).toBeTruthy()
  })
})

// P2 S-10: only the 4 weights the design uses are downloaded (fewer render-blocking font files).
describe('index.html fonts', () => {
  it('loads Cairo and Inter at 400-700 only, with display=swap', () => {
    const html = readFileSync(join(process.cwd(), 'index.html'), 'utf8')
    const href = html.match(/fonts\.googleapis\.com\/css2\?[^"]+/)[0]
    expect(href).toContain('family=Cairo:wght@400;500;600;700')
    expect(href).toContain('family=Inter:wght@400;500;600;700')
    expect(href).toContain('display=swap')
  })
})

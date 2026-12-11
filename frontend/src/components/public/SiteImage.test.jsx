import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useUIStore } from '../../store/uiStore'
import SiteImage from './SiteImage'

// P2 A-01 / S-08: kept photos are lazy WebP with a size; removed ones show a translated brand placeholder.
describe.each([['ar', 'الصورة هتتضاف قريباً'], ['en', 'Photo coming soon']])('SiteImage (%s)', (lang, placeholder) => {
  beforeEach(() => useUIStore.setState({ language: lang }))

  it('renders a lazy WebP with width and height', () => {
    render(<SiteImage name="rfq" alt="x" />)
    const img = screen.getByRole('img', { name: 'x' })
    expect(img).toHaveAttribute('src', expect.stringMatching(/\.webp$/))
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('width')
    expect(img).toHaveAttribute('height')
  })

  it('shows the brand placeholder when there is no photo', () => {
    render(<SiteImage />)
    expect(screen.getByRole('img', { name: placeholder })).toBeInTheDocument()
  })

  it.each(['mockup-quotes', 'mockup-po', 'mockup-flow'])('renders the %s mockup with translated text', (name) => {
    render(<SiteImage name={name} alt="m" />)
    expect(screen.getByRole('img', { name: 'm' })).toBeInTheDocument()
    expect(screen.getByTestId(name)).toBeInTheDocument()
    // no raw i18n key may leak into the page
    expect(document.body.textContent).not.toMatch(/mockup\./)
  })
})

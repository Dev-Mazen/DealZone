import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock('../../shared/api/services/photoService', async (orig) => ({
  ...(await orig()),
  photoService: { listCompany: vi.fn(), uploadMine: vi.fn(), deleteMine: vi.fn() },
}))
import { photoService } from '../../shared/api/services/photoService'
import CompanyPhotosCard from './CompanyPhotosCard'
import { CompanyLogo, WorkshopPhotos } from './CompanyPhotos'

const wrap = (ui) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)
const png = (name) => new File([new Uint8Array(50)], name, { type: 'image/png' })

describe.each(['ar', 'en'])('company photos in %s', (lang) => {
  const tr = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('public profile without photos shows the first letter and no workshop block', async () => {
    photoService.listCompany.mockResolvedValue([])
    const { container } = wrap(<><CompanyLogo companyId="c1" name="Nile Textiles" className="box" /><WorkshopPhotos companyId="c1" /></>)
    await waitFor(() => expect(photoService.listCompany).toHaveBeenCalled())
    expect(container).toHaveTextContent('N')
    expect(screen.queryByTestId('company-logo')).toBeNull()
    expect(screen.queryByTestId('workshop-photos')).toBeNull()
  })

  it('public profile shows the logo and the workshop photos', async () => {
    photoService.listCompany.mockResolvedValue([
      { id: 'l1', kind: 'Logo' }, { id: 'w1', kind: 'Workshop' }, { id: 'w2', kind: 'Workshop' },
    ])
    wrap(<><CompanyLogo companyId="c1" name="Nile Textiles" /><WorkshopPhotos companyId="c1" /></>)
    expect(await screen.findByTestId('company-logo')).toHaveAttribute('alt', tr('photo.company.logoAlt', { name: 'Nile Textiles' }))
    expect(screen.getByTestId('workshop-photos')).toHaveTextContent(tr('photo.public.workshop'))
    expect(screen.getAllByRole('button', { name: /./ }).length).toBeGreaterThanOrEqual(2)
  })

  it('the settings card has a logo (1) and a workshop (8) picker and uploads with the right kind', async () => {
    photoService.listCompany.mockResolvedValue([])
    photoService.uploadMine.mockResolvedValue({ id: 'new' })
    wrap(<CompanyPhotosCard companyId="c1" />)
    const logo = await screen.findByTestId('logo-picker')
    const workshop = screen.getByTestId('workshop-picker')
    expect(logo).toHaveTextContent(tr('photo.count', { count: 0, max: 1 }))
    expect(workshop).toHaveTextContent(tr('photo.count', { count: 0, max: 8 }))

    fireEvent.change(logo.querySelector('[data-testid="photo-input"]'), { target: { files: [png('logo.png')] } })
    await waitFor(() => expect(photoService.uploadMine).toHaveBeenCalledTimes(1))
    expect(photoService.uploadMine.mock.calls[0][0]).toBe('Logo')

    fireEvent.change(workshop.querySelector('[data-testid="photo-input"]'), { target: { files: [png('w.png')] } })
    await waitFor(() => expect(photoService.uploadMine).toHaveBeenCalledTimes(2))
    expect(photoService.uploadMine.mock.calls[1][0]).toBe('Workshop')
  })

  it('removing a saved photo deletes it on the server', async () => {
    photoService.listCompany.mockResolvedValue([{ id: 'w1', kind: 'Workshop' }])
    photoService.deleteMine.mockResolvedValue()
    wrap(<CompanyPhotosCard companyId="c1" />)
    fireEvent.click(await screen.findByRole('button', { name: tr('photo.remove') }))
    await waitFor(() => expect(photoService.deleteMine).toHaveBeenCalledWith('w1'))
  })
})

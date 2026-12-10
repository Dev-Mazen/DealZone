import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { useUIStore } from '../../store/uiStore'
import { translations } from '../../hooks/useTranslation'

vi.mock('../../shared/api/services/photoService', async (orig) => ({
  ...(await orig()),
  photoService: { uploadMine: vi.fn(), deleteMine: vi.fn(async () => {}) },
}))
import { photoService, parseProductImages } from '../../shared/api/services/photoService'
import ProductImagesField from './ProductImagesField'
import ProductImages from './ProductImages'

const png = (name) => new File([new Uint8Array(50)], name, { type: 'image/png' })
const ID = '11111111-1111-1111-1111-111111111111'

function Host({ initial = [], onChange = () => {} }) {
  const [value, setValue] = useState(initial)
  return <ProductImagesField value={value} onChange={(v) => { setValue(v); onChange(v) }} />
}

describe('product image list from the API', () => {
  it('turns stored paths into full URLs and ignores anything unreadable', () => {
    expect(parseProductImages(null)).toEqual([])
    expect(parseProductImages('not json')).toEqual([])
    expect(parseProductImages('{"a":1}')).toEqual([])
    const [url] = parseProductImages(JSON.stringify([`/api/v1/company-photos/${ID}`]))
    expect(url).toMatch(new RegExp(`/api/v1/company-photos/${ID}$`))
  })
})

describe.each(['ar', 'en'])('product images in %s', (lang) => {
  const tr = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])
  beforeEach(() => {
    cleanup()
    vi.clearAllMocks()
    useUIStore.setState({ language: lang })
  })

  it('is optional: no photos is a normal state', () => {
    render(<Host />)
    expect(screen.getByTestId('photo-count')).toHaveTextContent(tr('photo.count', { count: 0, max: 5 }))
    expect(screen.getByText(tr('photo.product.label'))).toBeInTheDocument()
  })

  it('uploads a chosen photo as a Product image and adds its public path to the list', async () => {
    photoService.uploadMine.mockResolvedValue({ id: ID })
    const onChange = vi.fn()
    render(<Host onChange={onChange} />)
    fireEvent.change(screen.getByTestId('photo-input'), { target: { files: [png('a.png')] } })
    await waitFor(() => expect(onChange).toHaveBeenCalledWith([`/api/v1/company-photos/${ID}`]))
    expect(photoService.uploadMine.mock.calls[0][0]).toBe('Product')
    await waitFor(() => expect(screen.getAllByTestId('photo-thumb')).toHaveLength(1))
  })

  it('a failed upload shows as failed and can be removed; nothing is added to the list', async () => {
    photoService.uploadMine.mockRejectedValue(new Error('boom'))
    const onChange = vi.fn()
    render(<Host onChange={onChange} />)
    fireEvent.change(screen.getByTestId('photo-input'), { target: { files: [png('a.png')] } })
    expect(await screen.findByText(tr('photo.failed'))).toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: tr('photo.remove') }))
    expect(screen.queryByTestId('photo-thumb')).toBeNull()
  })

  it('removing a saved photo drops it from the list but keeps the file until the product is saved', async () => {
    const onChange = vi.fn()
    render(<Host initial={[`/api/v1/company-photos/${ID}`]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: tr('photo.remove') }))
    expect(onChange).toHaveBeenCalledWith([])
    expect(photoService.deleteMine).not.toHaveBeenCalled()
  })

  it('the marketplace shows nothing without images, and opens them when there are some', async () => {
    const { container } = render(<ProductImages images={[]} />)
    expect(container).toBeEmptyDOMElement()
    cleanup()
    render(<ProductImages images={['/a.jpg', '/b.jpg']} />)
    await userEvent.click(screen.getByTestId('product-image'))
    expect(screen.getByTestId('photo-lightbox')).toBeInTheDocument()
  })
})

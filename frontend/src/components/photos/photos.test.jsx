import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, cleanup, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useUIStore } from '../../store/uiStore'
import { translations, hasTranslation } from '../../hooks/useTranslation'
import PhotoPicker from './PhotoPicker'
import PhotoGallery from './PhotoGallery'
import PhotoLightbox from './PhotoLightbox'
import { isAcceptedImage, shrinkImage } from '../../utils/imageResize'

const png = (name = 'a.png', type = 'image/png', size = 100) => new File([new Uint8Array(size)], name, { type })

const SERVER_CODES = ['photo.fileRequired', 'photo.fileTooLarge', 'photo.fileType', 'photo.invalidImage', 'photo.limit', 'photo.notAllowedNow', 'photo.productImagesInvalid']

describe('photo error codes', () => {
  it('every code the API can return is translated in Arabic and English', () => {
    for (const code of SERVER_CODES) {
      expect(hasTranslation(code), code).toBe(true)
      expect(translations.ar[code], code).toBeTruthy()
      expect(translations.en[code], code).toBeTruthy()
    }
  })
})

describe('image helpers', () => {
  it('accepts only JPG, PNG and WebP', () => {
    expect(isAcceptedImage(png('a.png', 'image/png'))).toBe(true)
    expect(isAcceptedImage(png('a.webp', 'image/webp'))).toBe(true)
    expect(isAcceptedImage(png('a.gif', 'image/gif'))).toBe(false)
    expect(isAcceptedImage(png('a.pdf', 'application/pdf'))).toBe(false)
  })

  it('sends the original file when the browser cannot shrink it', async () => {
    const file = png()
    expect(await shrinkImage(file)).toBe(file)
  })
})

describe.each(['ar', 'en'])('PhotoPicker in %s', (lang) => {
  const tr = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])
  const user = userEvent.setup()

  beforeEach(() => {
    cleanup()
    useUIStore.setState({ language: lang })
  })

  it('works with zero photos: shows the count and the add button, nothing is required', () => {
    render(<PhotoPicker items={[]} max={5} onAdd={vi.fn()} onRemove={vi.fn()} />)
    expect(screen.getByTestId('photo-count')).toHaveTextContent(tr('photo.count', { count: 0, max: 5 }))
    expect(screen.getByRole('button', { name: tr('photo.choose') })).toBeEnabled()
    expect(screen.queryByTestId('photo-thumb')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('hands a chosen image to onAdd and ignores other file types with a translated message', async () => {
    const onAdd = vi.fn()
    render(<PhotoPicker items={[]} max={5} onAdd={onAdd} onRemove={vi.fn()} />)
    const input = screen.getByTestId('photo-input')
    fireEvent.change(input, { target: { files: [png('ok.png'), png('doc.pdf', 'application/pdf')] } })
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(1))
    expect(onAdd.mock.calls[0][0]).toHaveLength(1)
    expect(onAdd.mock.calls[0][0][0].name).toBe('ok.png')
    expect(screen.getByRole('alert')).toHaveTextContent(tr('photo.fileType'))
  })

  it('stops at the limit and says how many are allowed', async () => {
    const onAdd = vi.fn()
    const items = [{ id: '1', previewUrl: 'blob:1' }, { id: '2', previewUrl: 'blob:2' }]
    render(<PhotoPicker items={items} max={3} onAdd={onAdd} onRemove={vi.fn()} />)
    fireEvent.change(screen.getByTestId('photo-input'), { target: { files: [png('a.png'), png('b.png')] } })
    await waitFor(() => expect(onAdd).toHaveBeenCalled())
    expect(onAdd.mock.calls[0][0]).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent(tr('photo.limitReached', { max: 3 }))
  })

  it('refuses a photo above the size limit', async () => {
    const onAdd = vi.fn()
    render(<PhotoPicker items={[]} max={5} maxBytes={50} onAdd={onAdd} onRemove={vi.fn()} />)
    fireEvent.change(screen.getByTestId('photo-input'), { target: { files: [png('big.png', 'image/png', 500)] } })
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(tr('photo.fileTooLarge')))
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('shows thumbnails with a remove button, upload progress and a failed marker; hides adding when full', async () => {
    const onRemove = vi.fn()
    const items = [
      { id: 'a', previewUrl: 'blob:a', status: 'ready' },
      { id: 'b', previewUrl: 'blob:b', status: 'uploading', progress: 40 },
      { id: 'c', previewUrl: 'blob:c', status: 'error' },
    ]
    render(<PhotoPicker items={items} max={3} onAdd={vi.fn()} onRemove={onRemove} />)
    expect(screen.getAllByTestId('photo-thumb')).toHaveLength(3)
    expect(screen.getByText(tr('photo.uploading', { percent: 40 }))).toBeInTheDocument()
    expect(screen.getByText(tr('photo.failed'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: tr('photo.choose') })).toBeNull()
    expect(screen.queryByRole('button', { name: tr('photo.addMore') })).toBeNull()
    const removes = screen.getAllByRole('button', { name: tr('photo.remove') })
    expect(removes).toHaveLength(2) // none while uploading
    await user.click(removes[0])
    expect(onRemove).toHaveBeenCalledWith('a')
  })

  it('has a camera input for phones', () => {
    render(<PhotoPicker items={[]} max={5} onAdd={vi.fn()} onRemove={vi.fn()} />)
    expect(screen.getByTestId('photo-camera-input')).toHaveAttribute('capture', 'environment')
  })
})

describe.each(['ar', 'en'])('PhotoGallery and lightbox in %s', (lang) => {
  const tr = (k, p = {}) => Object.entries(p).reduce((s, [a, v]) => s.replace(`{${a}}`, v), translations[lang][k])
  const photos = [{ id: '1', src: '/a.jpg' }, { id: '2', src: '/b.jpg' }, { id: '3', src: '/c.jpg' }]

  beforeEach(() => {
    cleanup()
    useUIStore.setState({ language: lang })
  })

  it('renders nothing when there are no photos', () => {
    const { container } = render(<PhotoGallery photos={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('opens a photo, moves with the arrow buttons, and closes with Escape', async () => {
    render(<PhotoGallery photos={photos} />)
    fireEvent.click(screen.getByRole('button', { name: tr('photo.open', { n: 2 }) }))
    const box = screen.getByTestId('photo-lightbox')
    expect(box).toHaveAccessibleName(tr('photo.alt', { n: 2, total: 3 }))
    fireEvent.click(screen.getByRole('button', { name: tr('photo.next') }))
    expect(screen.getByRole('img')).toHaveAttribute('src', '/c.jpg')
    fireEvent.click(screen.getByRole('button', { name: tr('photo.next') }))
    expect(screen.getByRole('img')).toHaveAttribute('src', '/a.jpg') // wraps around
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('photo-lightbox')).toBeNull()
  })

  it('arrow keys follow the reading direction', () => {
    render(<PhotoLightbox photos={photos} startIndex={0} onClose={vi.fn()} />)
    fireEvent.keyDown(document, { key: 'ArrowRight' })
    // Arabic reads right-to-left, so the right arrow goes back (wraps to the last photo)
    expect(screen.getByRole('img')).toHaveAttribute('src', lang === 'ar' ? '/c.jpg' : '/b.jpg')
  })
})

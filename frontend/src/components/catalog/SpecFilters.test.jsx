import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useUIStore } from '../../store/uiStore'
import SpecFilters, { filterFieldsOf } from './SpecFilters'

const templates = [{
  sectorId: 't', fields: [
    { key: 'material', type: 'select', labelEn: 'Material', labelAr: 'الخامة', options: [
      { value: 'cotton', labelEn: 'Cotton', labelAr: 'قطن' }, { value: 'polyester', labelEn: 'Polyester', labelAr: 'بوليستر' }] },
    { key: 'gsm', type: 'number', labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' },
  ],
}]
const Pill = ({ active, onClick, children }) => <button type="button" aria-pressed={active} onClick={onClick}>{children}</button>

describe('filterFieldsOf', () => {
  it('finds the material and GSM fields from the templates, and nothing when a sector has none', () => {
    const f = filterFieldsOf(templates)
    expect(f.material.options).toHaveLength(2)
    expect(f.gsm.key).toBe('gsm')
    expect(filterFieldsOf([{ fields: [{ key: 'form', type: 'select', options: [{ value: 'a' }] }] }])).toEqual({ material: null, gsm: null })
    expect(filterFieldsOf(undefined)).toEqual({ material: null, gsm: null })
  })
})

describe.each([
  ['en', 'Cotton', 'Material', 'From', 'To'],
  ['ar', 'قطن', 'الخامة', 'من', 'إلى'],
])('SpecFilters (%s)', (lang, cotton, materialLabel, fromLabel, toLabel) => {
  beforeEach(() => useUIStore.setState({ language: lang }))
  const mount = (value, onChange) =>
    render(<SpecFilters fields={filterFieldsOf(templates)} value={value} onChange={onChange} FilterPill={Pill} />)

  it('shows the material chips and the GSM range in the page language, and reports each change', () => {
    const onChange = vi.fn()
    mount({ material: '', gsmMin: '', gsmMax: '' }, onChange)
    expect(screen.getByText(materialLabel)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: cotton }))
    expect(onChange).toHaveBeenLastCalledWith({ material: 'cotton' })
    fireEvent.change(screen.getByLabelText(fromLabel), { target: { value: '120' } })
    expect(onChange).toHaveBeenLastCalledWith({ gsmMin: '120' })
    fireEvent.change(screen.getByLabelText(toLabel), { target: { value: '200' } })
    expect(onChange).toHaveBeenLastCalledWith({ gsmMax: '200' })
  })

  it('marks the chosen material and "All" clears it', () => {
    const onChange = vi.fn()
    mount({ material: 'cotton', gsmMin: '100', gsmMax: '' }, onChange)
    expect(screen.getByRole('button', { name: cotton })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText(fromLabel)).toHaveValue(100)
    fireEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'All' : /الكل/ }))
    expect(onChange).toHaveBeenLastCalledWith({ material: null })
  })

  it('renders nothing when the template has neither field', () => {
    const { container } = render(<SpecFilters fields={{ material: null, gsm: null }} value={{}} onChange={vi.fn()} FilterPill={Pill} />)
    expect(container).toBeEmptyDOMElement()
  })
})

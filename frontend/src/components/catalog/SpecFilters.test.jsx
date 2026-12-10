import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useUIStore } from '../../store/uiStore'
import SpecFilters, { filterFieldsOf, migrateLegacySpecParams, specValuesOf } from './SpecFilters'

const textiles = {
  sectorId: 'tex', fields: [
    { key: 'material', type: 'select', filterable: true, labelEn: 'Material', labelAr: 'الخامة', options: [
      { value: 'cotton', labelEn: 'Cotton', labelAr: 'قطن' }, { value: 'polyester', labelEn: 'Polyester', labelAr: 'بوليستر' }] },
    { key: 'gsm', type: 'number', filterable: true, labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' },
    { key: 'colour', type: 'text', filterable: false, labelEn: 'Colour', labelAr: 'اللون' },
  ],
}
const metals = {
  sectorId: 'met', fields: [
    { key: 'form', type: 'select', filterable: true, labelEn: 'Form', labelAr: 'الشكل', options: [
      { value: 'rebar', labelEn: 'Rebar', labelAr: 'حديد تسليح' }] },
    { key: 'size', type: 'number', filterable: true, labelEn: 'Thickness (mm)', labelAr: 'السُمك (مم)' },
    { key: 'grade', type: 'text', labelEn: 'Grade', labelAr: 'الدرجة' },
  ],
}
const Pill = ({ active, onClick, children }) => <button type="button" aria-pressed={active} onClick={onClick}>{children}</button>

describe('filterFieldsOf', () => {
  it('keeps only the fields the template marks filterable (chips for choices, a range for numbers)', () => {
    expect(filterFieldsOf([textiles, metals], 'tex').map((f) => f.key)).toEqual(['material', 'gsm'])
    expect(filterFieldsOf([textiles, metals], 'met').map((f) => f.key)).toEqual(['form', 'size'])
  })

  it('with no sector chosen it uses the only template, and nothing when several sectors would mix their keys', () => {
    expect(filterFieldsOf([metals]).map((f) => f.key)).toEqual(['form', 'size'])
    expect(filterFieldsOf([textiles, metals])).toEqual([])
    expect(filterFieldsOf(undefined)).toEqual([])
    expect(filterFieldsOf([{ sectorId: 'x', fields: [{ key: 'form', type: 'select', options: [{ value: 'a' }] }] }], 'x')).toEqual([])
  })
})

describe('older links keep working', () => {
  it('maps material / gsmMin / gsmMax onto the generic spec.* names', () => {
    const next = migrateLegacySpecParams(new URLSearchParams('cat=1&material=cotton&gsmMin=100&gsmMax=200'))
    expect(specValuesOf(next)).toEqual({ 'spec.material': 'cotton', 'spec.gsm.min': '100', 'spec.gsm.max': '200' })
    expect(next.get('cat')).toBe('1')
    expect(next.get('material')).toBeNull()
  })

  it('leaves a link without the old names alone', () => {
    expect(migrateLegacySpecParams(new URLSearchParams('cat=1&spec.form=rebar'))).toBeNull()
    expect(specValuesOf(new URLSearchParams('cat=1&spec.form=rebar'))).toEqual({ 'spec.form': 'rebar' })
  })
})

describe.each([
  ['en', 'Cotton', 'Material', 'Weight (GSM)', 'From', 'To'],
  ['ar', 'قطن', 'الخامة', 'الوزن (جم/م٢)', 'من', 'إلى'],
])('SpecFilters (%s)', (lang, cotton, materialLabel, gsmLabel, fromLabel, toLabel) => {
  beforeEach(() => useUIStore.setState({ language: lang }))
  const mount = (fields, value, onChange) => render(<SpecFilters fields={fields} value={value} onChange={onChange} FilterPill={Pill} />)
  const tex = filterFieldsOf([textiles], 'tex')

  it('builds chips and a range from the template and reports each change under its spec.* name', () => {
    const onChange = vi.fn()
    mount(tex, {}, onChange)
    expect(screen.getByText(materialLabel)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: cotton }))
    expect(onChange).toHaveBeenLastCalledWith({ 'spec.material': 'cotton' })
    fireEvent.change(screen.getByLabelText(`${gsmLabel} ${fromLabel}`), { target: { value: '120' } })
    expect(onChange).toHaveBeenLastCalledWith({ 'spec.gsm.min': '120' })
    fireEvent.change(screen.getByLabelText(`${gsmLabel} ${toLabel}`), { target: { value: '200' } })
    expect(onChange).toHaveBeenLastCalledWith({ 'spec.gsm.max': '200' })
  })

  it('marks the chosen chip and "All" clears it', () => {
    const onChange = vi.fn()
    mount(tex, { 'spec.material': 'cotton', 'spec.gsm.min': '100' }, onChange)
    expect(screen.getByRole('button', { name: cotton })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText(`${gsmLabel} ${fromLabel}`)).toHaveValue(100)
    fireEvent.click(screen.getByRole('button', { name: lang === 'en' ? 'All' : /الكل/ }))
    expect(onChange).toHaveBeenLastCalledWith({ 'spec.material': null })
  })

  it('shows other sectors\' own fields too (metals: form and thickness), not material and GSM', () => {
    mount(filterFieldsOf([metals], 'met'), {}, vi.fn())
    expect(screen.getByText(lang === 'en' ? 'Form' : 'الشكل')).toBeInTheDocument()
    expect(screen.getByText(lang === 'en' ? 'Thickness (mm)' : 'السُمك (مم)')).toBeInTheDocument()
    expect(screen.queryByText(materialLabel)).toBeNull()
    expect(screen.queryByText(gsmLabel)).toBeNull()
  })

  it('renders nothing when the template has no filterable field', () => {
    const { container } = mount([], {}, vi.fn())
    expect(container).toBeEmptyDOMElement()
  })
})

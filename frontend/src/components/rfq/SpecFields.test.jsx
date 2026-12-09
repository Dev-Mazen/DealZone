import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm } from 'react-hook-form'
import { useUIStore } from '../../store/uiStore'
import SpecFields, { SpecValuesList, templateForCategory, flattenCategories } from './SpecFields'

const fields = [
  { key: 'gsm', type: 'number', required: true, labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)' },
  {
    key: 'quantityUnit', type: 'unit', required: true, labelEn: 'Quantity unit', labelAr: 'وحدة الكمية',
    options: [{ value: 'meter', labelEn: 'Metre', labelAr: 'متر' }, { value: 'kg', labelEn: 'Kilogram', labelAr: 'كيلوجرام' }],
  },
]
const templates = [{ sectorId: 'tex', sectorCode: 'TEXTILES', isOpen: true, fields }]
const tree = [
  { id: 'tex', parentCategoryId: null, subCategories: [{ id: 'cotton', parentCategoryId: 'tex', subCategories: [] }] },
  { id: 'met', parentCategoryId: null, subCategories: [] },
]

function Harness({ onValues }) {
  const { register, watch } = useForm({ defaultValues: { items: [{ specValues: {} }] } })
  onValues(watch('items.0.specValues'))
  return <SpecFields fields={fields} index={0} register={register} />
}

describe.each([
  ['en', 'Weight (GSM)', 'Metre', 'Sector specifications'],
  ['ar', 'الوزن (جم/م٢)', 'متر', 'مواصفات القطاع'],
])('SpecFields (%s)', (lang, gsmLabel, metre, title) => {
  beforeEach(() => useUIStore.setState({ language: lang }))

  it('renders the template labels and options in the page language and collects values', async () => {
    let values = {}
    render(<Harness onValues={(v) => { values = v }} />)
    expect(screen.getByText(title)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText((c) => c.startsWith(gsmLabel)), '180')
    await userEvent.selectOptions(screen.getByRole('combobox'), metre)
    expect(values).toMatchObject({ gsm: '180', quantityUnit: 'meter' })
  })

  it('renders nothing without a template (closed sector)', () => {
    const { container } = render(<SpecFields fields={undefined} index={0} register={() => ({})} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows labels, never raw keys, for a closed sector or a field the template no longer has', () => {
    const display = [
      { key: 'gsm', labelEn: 'Weight (GSM)', labelAr: 'الوزن (جم/م٢)', value: '180' },
      { key: 'quantityUnit', labelEn: 'Quantity unit', labelAr: 'وحدة الكمية', value: 'meter', valueEn: 'Metre', valueAr: 'متر' },
      { key: 'oldField', labelEn: null, labelAr: null, value: 'x' },
    ]
    render(<SpecValuesList display={display} />)
    expect(screen.getByText(metre)).toBeInTheDocument()
    expect(screen.getByText(`${gsmLabel}:`)).toBeInTheDocument()
    expect(screen.getByText(lang === 'en' ? 'Specification:' : 'مواصفة:')).toBeInTheDocument()
    expect(screen.queryByText(/oldField|quantityUnit/)).toBeNull()
  })
})

describe('templateForCategory', () => {
  it('finds the template of the root sector, none for a sector without one', () => {
    const flat = flattenCategories(tree)
    expect(templateForCategory(templates, flat, 'cotton')?.sectorCode).toBe('TEXTILES')
    expect(templateForCategory(templates, flat, 'met')).toBeNull()
  })
})

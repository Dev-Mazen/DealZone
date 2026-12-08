// Single source of truth for governorates in the frontend.
// Values and names match the backend list exactly
// (backend/src/DealZone.Domain/Common/EgyptGovernorates.cs), so the API validator accepts them.
// `aliases` keeps older spellings working when reading existing data.
export const GOVERNORATES = [
  { key: 'cairo', value: 'Cairo', ar: 'القاهرة', en: 'Cairo' },
  { key: 'giza', value: 'Giza', ar: 'الجيزة', en: 'Giza' },
  { key: 'alexandria', value: 'Alexandria', ar: 'الإسكندرية', en: 'Alexandria' },
  { key: 'dakahlia', value: 'Dakahlia', ar: 'الدقهلية', en: 'Dakahlia' },
  { key: 'red_sea', value: 'Red Sea', ar: 'البحر الأحمر', en: 'Red Sea' },
  { key: 'beheira', value: 'Beheira', ar: 'البحيرة', en: 'Beheira' },
  { key: 'faiyum', value: 'Faiyum', ar: 'الفيوم', en: 'Faiyum', aliases: ['Fayoum', 'Fayum'] },
  { key: 'gharbia', value: 'Gharbia', ar: 'الغربية', en: 'Gharbia' },
  { key: 'ismailia', value: 'Ismailia', ar: 'الإسماعيلية', en: 'Ismailia' },
  { key: 'menofia', value: 'Menofia', ar: 'المنوفية', en: 'Menofia', aliases: ['Monufia', 'Menoufia'] },
  { key: 'minya', value: 'Minya', ar: 'المنيا', en: 'Minya' },
  { key: 'qaliubiya', value: 'Qaliubiya', ar: 'القليوبية', en: 'Qaliubiya', aliases: ['Qalyubia'] },
  { key: 'new_valley', value: 'New Valley', ar: 'الوادي الجديد', en: 'New Valley' },
  { key: 'suez', value: 'Suez', ar: 'السويس', en: 'Suez' },
  { key: 'aswan', value: 'Aswan', ar: 'أسوان', en: 'Aswan' },
  { key: 'assiut', value: 'Assiut', ar: 'أسيوط', en: 'Assiut', aliases: ['Asyut'] },
  { key: 'beni_suef', value: 'Beni Suef', ar: 'بني سويف', en: 'Beni Suef' },
  { key: 'port_said', value: 'Port Said', ar: 'بورسعيد', en: 'Port Said' },
  { key: 'damietta', value: 'Damietta', ar: 'دمياط', en: 'Damietta' },
  { key: 'sharqia', value: 'Sharqia', ar: 'الشرقية', en: 'Sharqia' },
  { key: 'south_sinai', value: 'South Sinai', ar: 'جنوب سيناء', en: 'South Sinai' },
  { key: 'kafr_el_sheikh', value: 'Kafr El Sheikh', ar: 'كفر الشيخ', en: 'Kafr El Sheikh', aliases: ['Kafr el-Sheikh'] },
  { key: 'matrouh', value: 'Matrouh', ar: 'مطروح', en: 'Matrouh', aliases: ['Matruh'] },
  { key: 'luxor', value: 'Luxor', ar: 'الأقصر', en: 'Luxor' },
  { key: 'qena', value: 'Qena', ar: 'قنا', en: 'Qena' },
  { key: 'north_sinai', value: 'North Sinai', ar: 'شمال سيناء', en: 'North Sinai' },
  { key: 'sohag', value: 'Sohag', ar: 'سوهاج', en: 'Sohag' },
]

const clean = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/[ً-ٟ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z؀-ۿ]/g, '')

/** يحوّل أي قيمة (عربي/إنجليزي/اختلافات كتابة) للقيمة المخزنة، أو '' لو مش معروفة */
export function normalizeGovernorate(raw) {
  const c = clean(raw)
  if (!c) return ''
  const g = GOVERNORATES.find((x) =>
    [x.key, x.value, x.ar, x.en, ...(x.aliases || [])].some((name) => clean(name) === c)
  )
  return g ? g.value : ''
}

export const governorateLabel = (value, isAr) => {
  const g = GOVERNORATES.find((x) => x.value === normalizeGovernorate(value))
  return g ? (isAr ? g.ar : g.en) : value || ''
}

export const governorateOptions = (isAr) =>
  GOVERNORATES.map((g) => ({ value: g.value, label: isAr ? g.ar : g.en })).sort((a, b) =>
    a.label.localeCompare(b.label, isAr ? 'ar' : 'en')
  )

export const getGovernorateOptions = governorateOptions

/** The RFQ item DTO returns one `materialName` (the wizard generates it from the template); the Ar/En/code fields are the old fallback. */
export function rfqItemName(item, isAr) {
  return item?.materialName || (isAr ? item?.materialNameAr || item?.materialNameEn : item?.materialNameEn || item?.materialNameAr) || item?.materialCode || ''
}

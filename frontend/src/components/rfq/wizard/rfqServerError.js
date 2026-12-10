/**
 * Turns a failed "create RFQ" call into something the wizard can show: a message per field (next to the field)
 * plus one message above the Send button. The server's validation text is English only, so the wording always
 * comes from our own i18n keys; the server's error code (when it sends one) is used for the exact reason.
 */

const STEP_OF = { sector: 0, title: 2 }

/** Field id (same ids as `validate()` in rfqWizard.js) for a server property name, or null when unknown. */
export function fieldForProperty(name, { firstSpecKey } = {}) {
  const raw = String(name || '')
  const lower = raw.toLowerCase()
  let m
  if (lower === 'deliverygovernorate' || lower === 'deliverycity') return { id: 'governorate', step: 1, key: 'wiz.err.gov' }
  if (lower === 'closingdateutc') return { id: 'closingDays', step: 1, key: 'wiz.srv.closing' }
  if (lower === 'requireddeliverydateutc') return { id: 'neededBy', step: 1, key: 'wiz.err.neededBy' }
  if (lower === 'title') return { id: 'title', step: STEP_OF.title, key: 'wiz.err.title' }
  if (lower === 'notes') return { id: 'notes', step: 0, key: 'wiz.srv.notes' }
  if ((m = lower.match(/^items\[(\d+)\]\.quantity$/))) return { id: `item${m[1]}.quantity`, step: 1, key: 'wiz.err.qty' }
  if ((m = lower.match(/^items\[(\d+)\]\.(categoryid|materialname)$/))) {
    return firstSpecKey
      ? { id: `item${m[1]}.${firstSpecKey}`, step: 0, key: 'wiz.err.field', specField: firstSpecKey }
      : { id: 'sector', step: 0, key: 'wiz.err.sector' }
  }
  if ((m = raw.match(/^specvalues\.(.+)$/i))) return { id: `item0.${m[1]}`, step: 0, key: 'rfq.spec.invalid', specField: m[1] }
  return null
}

/**
 * @param err the error thrown by the api client (has status, problem, errorCodes, validationErrors)
 * @param ctx { t, codeText(code) -> text|null, fieldLabel(specKey) -> text, firstSpecKey }
 * @returns { kind: 'network'|'server'|'validation'|'other', message, fields: [{ id, step, text }] }
 */
export function describeSubmitError(err, { t, codeText = () => null, fieldLabel = () => '', firstSpecKey } = {}) {
  const status = err?.status ?? err?.response?.status ?? 0
  if (!err || status === 0) return { kind: 'network', message: t('wiz.srv.network'), fields: [] }
  if (status >= 500) return { kind: 'server', message: t('wiz.srv.server'), fields: [] }

  const errors = err.validationErrors || err.problem?.errors || null
  const codes = err.errorCodes || err.problem?.errorCodes || {}
  const fields = []
  let unmapped = false
  if (errors && typeof errors === 'object') {
    Object.keys(errors).forEach((prop) => {
      const f = fieldForProperty(prop, { firstSpecKey })
      if (!f) { unmapped = true; return }
      const code = [].concat(codes[prop] || codes[prop?.toLowerCase?.()] || [])[0]
      const byCode = code ? codeText(code) : null
      const text = byCode || t(f.key, { field: f.specField ? fieldLabel(f.specField) : '' })
      if (!fields.some((x) => x.id === f.id)) fields.push({ id: f.id, step: f.step, text })
    })
  }
  if (fields.length) {
    return { kind: 'validation', message: t('wiz.srv.fields', { reason: fields[0].text }), fields, unmapped }
  }
  // a business rule with a code (e.g. the chosen supplier is not verified) is already translated by the api client
  const known = err.code || Object.keys(codes).length || [403, 404, 409, 429].includes(status) ? err.message : null
  return { kind: 'other', message: known || t('wiz.srv.generic'), fields: [] }
}

import { useCallback, useEffect, useRef, useState } from 'react'

let counter = 0
const nextId = () => `draft-${Date.now()}-${counter++}`

/**
 * Photos chosen in a form but not uploaded yet (the RFQ or quote doesn't exist until the form is sent).
 * Items: { id, file, previewUrl, status: 'ready' | 'uploading' | 'done' | 'error', progress }.
 */
export function usePhotoDrafts() {
  const [items, setItems] = useState([])
  const urls = useRef(new Set())

  useEffect(() => {
    const all = urls.current
    return () => all.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  const add = useCallback((files) => {
    setItems((cur) => [
      ...cur,
      ...files.map((file) => {
        const previewUrl = URL.createObjectURL(file)
        urls.current.add(previewUrl)
        return { id: nextId(), file, previewUrl, status: 'ready', progress: 0 }
      }),
    ])
  }, [])

  const remove = useCallback((id) => {
    setItems((cur) => {
      const gone = cur.find((i) => i.id === id)
      if (gone) { URL.revokeObjectURL(gone.previewUrl); urls.current.delete(gone.previewUrl) }
      return cur.filter((i) => i.id !== id)
    })
  }, [])

  const patch = useCallback((id, p) => setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...p } : i))), [])
  const clear = useCallback(() => setItems([]), [])

  return { items, add, remove, patch, clear }
}

/**
 * Uploads the not-yet-uploaded drafts one by one with `uploadFn(file, onProgress)`. Never throws: a photo that fails is
 * marked and counted, because photos are optional and must not stop the form that was just saved.
 * Returns the number of photos that failed.
 */
export async function uploadDrafts(drafts, uploadFn) {
  let failed = 0
  for (const item of drafts.items.filter((i) => i.status !== 'done')) {
    drafts.patch(item.id, { status: 'uploading', progress: 0, error: null })
    try {
      await uploadFn(item.file, (progress) => drafts.patch(item.id, { progress }))
      drafts.patch(item.id, { status: 'done', progress: 100 })
    } catch (err) {
      failed += 1
      drafts.patch(item.id, { status: 'error', error: err?.message || true })
    }
  }
  return failed
}

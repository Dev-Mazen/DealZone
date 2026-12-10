import { useEffect, useState } from 'react'

/**
 * An image the browser can't fetch by itself because the API needs the user's token. `load()` returns the image as
 * a Blob (see photoService.*Blob). Public photos don't need this: give <img> their URL.
 */
export default function AuthImage({ load, alt = '', className = '', onClick, ...rest }) {
  const [src, setSrc] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let url = null
    let alive = true
    setSrc(null)
    setFailed(false)
    load()
      .then((blob) => {
        if (!alive) return
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (failed) return <div className={`${className} bg-slate-100`} role="img" aria-label={alt} />
  if (!src) return <div className={`${className} bg-slate-100 animate-pulse`} aria-hidden="true" />
  return <img src={src} alt={alt} className={className} onClick={onClick} {...rest} />
}

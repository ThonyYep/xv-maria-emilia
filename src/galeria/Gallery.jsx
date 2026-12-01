import { useCallback, useEffect, useRef, useState } from 'react'
import { SCRIPT_URL } from './config.js'

const NAME = 'María Emilia'
const MAX_SIDE = 2048
const QUALITY = 0.85
const REFRESH_MS = 30000

const thumb = (id, w = 600) => `https://drive.google.com/thumbnail?id=${id}&sz=w${w}`
const download = (id) => `https://drive.google.com/uc?export=download&id=${id}`

/* ───────── utilidades ───────── */
const readAsDataURL = (blob) =>
  new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(r.result)
    r.onerror = rej
    r.readAsDataURL(blob)
  })

async function prepare(file) {
  // Redimensiona y comprime en el teléfono para subir rápido
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', QUALITY))
    return { blob, mime: 'image/jpeg' }
  } catch {
    // Formatos que el navegador no puede leer (p. ej. HEIC en escritorio): se suben tal cual
    return { blob: file, mime: file.type || 'image/jpeg' }
  }
}

async function uploadOne(file, author) {
  const { blob, mime } = await prepare(file)
  const dataUrl = await readAsDataURL(blob)
  const res = await fetch(SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ data: dataUrl.split(',')[1], mime, author }),
  })
  const json = await res.json()
  if (!json.ok) throw new Error(json.error || 'Error al subir')
  return json.id
}

const store = {
  get: (k) => { try { return localStorage.getItem(k) || '' } catch { return '' } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch { /* sin almacenamiento */ } },
}

/* ───────── ornamentos ───────── */
function Sparkle({ size = 16, filled = false }) {
  return (
    <svg className="sparkle" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 1.5c.6 5.4 2.4 8.4 9.5 10.5-7.1 2.1-8.9 5.1-9.5 10.5-.6-5.4-2.4-8.4-9.5-10.5C9.6 9.9 11.4 6.9 12 1.5z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Divider({ filled }) {
  return (
    <div className="divider" aria-hidden="true">
      <span className="divider__line" />
      <Sparkle size={filled ? 11 : 15} filled={filled} />
      <span className="divider__line" />
    </div>
  )
}

/* ───────── visor ───────── */
function Lightbox({ photos, index, onClose, onMove }) {
  const p = photos[index]
  const touch = useRef(null)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') onMove(1)
      if (e.key === 'ArrowLeft') onMove(-1)
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose, onMove])

  if (!p) return null
  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - (touch.current ?? 0)
        if (Math.abs(dx) > 50) onMove(dx < 0 ? 1 : -1)
      }}
    >
      <img src={thumb(p.id, 1600)} alt="" onClick={(e) => e.stopPropagation()} />
      <div className="lightbox__bar" onClick={(e) => e.stopPropagation()}>
        <span>{p.author ? `Por ${p.author}` : `${index + 1} / ${photos.length}`}</span>
        <a href={download(p.id)} target="_blank" rel="noreferrer">Descargar</a>
      </div>
      <button className="lightbox__nav lightbox__nav--prev" aria-label="Anterior" onClick={(e) => { e.stopPropagation(); onMove(-1) }}>‹</button>
      <button className="lightbox__nav lightbox__nav--next" aria-label="Siguiente" onClick={(e) => { e.stopPropagation(); onMove(1) }}>›</button>
      <button className="lightbox__close" aria-label="Cerrar" onClick={onClose}>×</button>
    </div>
  )
}

/* ───────── app ───────── */
export default function Gallery() {
  const [photos, setPhotos] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [author, setAuthor] = useState(() => store.get('xv-autor'))
  const [progress, setProgress] = useState(null) // {done, total, failed}
  const [open, setOpen] = useState(-1)
  const inputRef = useRef(null)

  const load = useCallback(async () => {
    if (!SCRIPT_URL) { setLoading(false); return }
    try {
      const res = await fetch(SCRIPT_URL)
      const json = await res.json()
      if (json.ok) { setPhotos(json.photos); setError('') }
    } catch {
      setError('No pudimos cargar la galería. Intenta de nuevo en un momento.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => clearInterval(id)
  }, [load])

  const onFiles = async (e) => {
    const files = [...e.target.files].filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name))
    e.target.value = ''
    if (!files.length) return
    store.set('xv-autor', author)
    let done = 0
    let failed = 0
    setProgress({ done, total: files.length, failed })
    const queue = [...files]
    const worker = async () => {
      while (queue.length) {
        const f = queue.shift()
        try { await uploadOne(f, author.trim()) } catch { failed++ }
        done++
        setProgress({ done, total: files.length, failed })
      }
    }
    await Promise.all([worker(), worker()])
    await load()
    setTimeout(() => setProgress(null), failed ? 6000 : 3500)
  }

  const move = useCallback((d) => setOpen((i) => (i + d + photos.length) % photos.length), [photos.length])
  const uploading = progress && progress.done < progress.total

  return (
    <main className="g-page">
      <div className="g-frame" aria-hidden="true" />

      <header className="g-hero">
        <Divider />
        <p className="g-kicker">Galería de <span>mis XV años</span></p>
        <h1 className="g-name">{NAME}</h1>
        <p className="g-lead">Comparte los momentos que capturaste y revive la celebración con todos.</p>
        <Divider filled />
      </header>

      <section className="g-upload">
        <label className="g-field">
          <span>Tu nombre (opcional)</span>
          <input
            type="text"
            value={author}
            maxLength={40}
            placeholder="Ej. Tía Carmen"
            onChange={(e) => setAuthor(e.target.value)}
          />
        </label>
        <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={onFiles} />
        <button className="g-cta" disabled={!SCRIPT_URL || uploading} onClick={() => inputRef.current?.click()}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" />
          </svg>
          {uploading ? `Subiendo ${progress.done + 1} de ${progress.total}…` : 'Subir fotos'}
        </button>
        {progress && (
          <div className="g-progress" role="status">
            <div className="g-progress__bar" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
            {!uploading && (
              <p>
                {progress.failed
                  ? `Se subieron ${progress.total - progress.failed} de ${progress.total}. Intenta de nuevo con las que faltan.`
                  : '¡Gracias! Tus fotos ya están en la galería ✦'}
              </p>
            )}
          </div>
        )}
        {!SCRIPT_URL && <p className="g-note">La galería se activará muy pronto.</p>}
      </section>

      <section className="g-gallery">
        <div className="g-gallery__head">
          <span className="g-eyebrow">Momentos compartidos</span>
          {photos.length > 0 && <span className="g-count">{photos.length} {photos.length === 1 ? 'foto' : 'fotos'}</span>}
        </div>

        {loading && <p className="g-empty">Cargando fotos…</p>}
        {error && <p className="g-empty">{error}</p>}
        {!loading && !error && SCRIPT_URL && photos.length === 0 && (
          <p className="g-empty">Aún no hay fotos. ¡Sé la primera persona en compartir una!</p>
        )}

        <div className="g-grid">
          {photos.map((p, i) => (
            <button key={p.id} className="g-tile" style={{ animationDelay: `${Math.min(i, 12) * 60}ms` }} onClick={() => setOpen(i)}>
              <img src={thumb(p.id)} alt={p.author ? `Foto de ${p.author}` : 'Foto del evento'} loading="lazy" />
            </button>
          ))}
        </div>
      </section>

      <footer className="g-footer">✦ Gracias por celebrar conmigo ✦</footer>

      {open >= 0 && <Lightbox photos={photos} index={open} onClose={() => setOpen(-1)} onMove={move} />}
    </main>
  )
}

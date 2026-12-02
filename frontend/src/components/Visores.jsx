import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react'

// Todo se ve dentro de la plataforma: PDFs e imágenes en un modal, nunca en otra pestaña.

function Marco({ titulo, onCerrar, acciones, children, ancho }) {
  const ref = useRef(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog className="modal visor" ref={ref} onClose={onCerrar} style={ancho ? { width: ancho } : undefined} aria-label={titulo}>
      <div className="vh">
        <h2>{titulo}</h2>
        <div className="vacc">{acciones}<button className="btn" onClick={() => ref.current?.close()} autoFocus><X />Cerrar</button></div>
      </div>
      {children}
    </dialog>
  )
}

export function VisorPdf({ titulo, url, archivo, onCerrar }) {
  const [estado, setEstado] = useState('cargando')
  const [blobUrl, setBlobUrl] = useState(null)
  useEffect(() => {
    // Se descarga primero para poder mostrar un error claro si el documento no existe.
    let vivo = true, creado = null
    fetch(url).then(async r => {
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'El documento no está disponible') }
      creado = URL.createObjectURL(await r.blob())
      if (vivo) { setBlobUrl(creado); setEstado('listo') }
    }).catch(e => vivo && setEstado(e.message))
    return () => { vivo = false; if (creado) URL.revokeObjectURL(creado) }
  }, [url])
  return (
    <Marco titulo={titulo} onCerrar={onCerrar} ancho="min(1100px, 96vw)"
      acciones={blobUrl && <a className="btn" href={blobUrl} download={archivo || 'documento.pdf'}><Download />Descargar</a>}>
      <div className="vbody pdf">
        {estado === 'cargando' && <div className="skel" style={{ height: '100%' }} />}
        {estado === 'listo' && <iframe title={titulo} src={blobUrl + '#view=FitH'} />}
        {estado !== 'cargando' && estado !== 'listo' && <div className="empty">{estado}</div>}
      </div>
    </Marco>
  )
}

export function VisorImagenes({ titulo, imagenes, inicio = 0, onCerrar }) {
  const [i, setI] = useState(inicio)
  const n = imagenes.length
  useEffect(() => {
    const tecla = (e) => { if (e.key === 'ArrowRight') setI(x => (x + 1) % n); if (e.key === 'ArrowLeft') setI(x => (x - 1 + n) % n) }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [n])
  const src = (u, t) => u + (u.includes('?') ? '&' : '?') + 'v=2&t=' + t
  return (
    <Marco titulo={titulo} onCerrar={onCerrar} ancho="min(900px, 96vw)">
      <div className="vbody img">
        {n > 1 && <button className="nav izq" onClick={() => setI((i - 1 + n) % n)} aria-label="Anterior"><ChevronLeft /></button>}
        <img src={src(imagenes[i], 'grande')} alt={`${titulo}, imagen ${i + 1} de ${n}`} />
        {n > 1 && <button className="nav der" onClick={() => setI((i + 1) % n)} aria-label="Siguiente"><ChevronRight /></button>}
      </div>
      {n > 1 && (
        <div className="miniaturas">
          {imagenes.map((u, k) => (
            <button key={u} className={k === i ? 'activa' : ''} onClick={() => setI(k)} aria-label={`Imagen ${k + 1}`}><img src={src(u, 'chica')} alt="" /></button>
          ))}
        </div>
      )}
    </Marco>
  )
}

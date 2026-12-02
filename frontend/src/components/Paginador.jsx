import { ChevronLeft, ChevronRight } from 'lucide-react'

// Números de página con huecos: 1 … 4 5 [6] 7 8 … 56
function paginas(actual, total) {
  const set = new Set([1, total, actual - 2, actual - 1, actual, actual + 1, actual + 2])
  const lista = [...set].filter(p => p >= 1 && p <= total).sort((a, b) => a - b)
  const out = []
  lista.forEach((p, k) => { if (k && p - lista[k - 1] > 1) out.push('…' + p); out.push(p) })
  return out
}

export default function Paginador({ pagina, total, porPagina, onPagina, cargando }) {
  const totalPag = Math.max(1, Math.ceil(total / porPagina))
  if (totalPag <= 1) return null
  const desde = (pagina - 1) * porPagina + 1
  const hasta = Math.min(pagina * porPagina, total)
  return (
    <nav className="paginador" aria-label="Páginas">
      <span className="pinfo">{desde.toLocaleString('es-MX')}–{hasta.toLocaleString('es-MX')} de {total.toLocaleString('es-MX')}</span>
      <div className="pbtns">
        <button className="pb" disabled={pagina === 1 || cargando} onClick={() => onPagina(pagina - 1)} aria-label="Página anterior"><ChevronLeft /></button>
        {paginas(pagina, totalPag).map(p => (typeof p === 'string'
          ? <span key={p} className="pgap">…</span>
          : <button key={p} className={'pb' + (p === pagina ? ' act' : '')} aria-current={p === pagina ? 'page' : undefined} disabled={cargando} onClick={() => onPagina(p)}>{p}</button>))}
        <button className="pb" disabled={pagina === totalPag || cargando} onClick={() => onPagina(pagina + 1)} aria-label="Página siguiente"><ChevronRight /></button>
      </div>
    </nav>
  )
}

import { useState } from 'react'
import { CircleDot } from 'lucide-react'
import { medidaTxt, nombreSinMedida } from '../api'

// Foto de la llanta; si no hay o falla, un hueco neutro.
export function Foto({ src, alt = '', className = 'thumb', tam = 26, t = 'chica' }) {
  const [fallo, setFallo] = useState(false)
  if (src) src += (src.includes('?') ? '&' : '?') + 'v=2' + (t !== 'media' ? '&t=' + t : '')
  if (!src || fallo) return <div className={className + ' ph'} aria-hidden="true"><CircleDot size={tam} /></div>
  return <img className={className} src={src} alt={alt} loading="lazy" onError={() => setFallo(true)} />
}

export const SEMAFORO = { N: 'Normal', A: 'En asignación', S: 'Sin abasto' }
export function Semaforo({ v }) {
  if (!v) return null
  return <span className={'semaf ' + v} title={SEMAFORO[v]} aria-label={SEMAFORO[v]} />
}

export const STATUS = { G: 'Gamma', F: 'Fuera de gamma', O: 'Obsoleta', I: 'Inactiva', R: 'Restringida', T: 'T', X: 'X' }
// Código de color del panel viejo: Gamma verde, Fuera de gamma y Restringida rojo, Obsoleta amarillo.
export const statusClase = (s) => ({ G: 'st-g', F: 'st-f', R: 'st-f', O: 'st-o' }[s] || 'st-x')
export function StatusPill({ s }) {
  if (!s) return null
  return <span className={'stpill ' + statusClase(s)}>{STATUS[s] || s}</span>
}

// El panel muestra el código (almcodtra: R-1, L-5, MONTACARGAS...) solo con
// la clase Muevetierra o Agrícola.
export const verCodigo = (estado) => estado.clase === 'muevetierra' || estado.clase === 'agricola'

export function titulo(a) {
  const med = medidaTxt(a)
  const resto = nombreSinMedida(a)
  return { medida: med || a.clave, nombre: [a.marca?.nombre, resto].filter(Boolean).join(' ') || a.descripcion }
}

export function Etiquetas({ a }) {
  return (
    <span className="tags">
      {a.precio.promocion > 0 && <span className="tag promo">Promo</span>}
      {a.campana && <span className="tag nc">Campaña</span>}
      {a.remate && <span className="tag promo">Remate</span>}

    </span>
  )
}

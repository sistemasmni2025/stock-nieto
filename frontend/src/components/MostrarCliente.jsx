import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight, Truck, X } from 'lucide-react'
import { dinero } from '../api'
import { Foto, titulo } from './comun'

// Pantalla para girar hacia el cliente: sin datos internos.
// Si el modelo tiene varias fotos se muestran todas en galería.
export default function MostrarCliente({ a, sucursal, nombreSucursal, onCerrar }) {
  const fotos = a.imagenes?.length ? a.imagenes : (a.imagen && !a.imagenGenerica ? [a.imagen] : [])
  const [i, setI] = useState(0)
  const n = fotos.length
  const mover = (d) => setI(x => (x + d + n) % n)
  useEffect(() => {
    const tecla = (e) => {
      if (e.key === 'Escape') onCerrar()
      if (n > 1 && e.key === 'ArrowRight') mover(1)
      if (n > 1 && e.key === 'ArrowLeft') mover(-1)
    }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [onCerrar, n]) // eslint-disable-line react-hooks/exhaustive-deps

  // Deslizar con el dedo en tablet o celular.
  const toque = useRef(null)
  const inicio = (e) => { toque.current = e.touches[0].clientX }
  const fin = (e) => {
    if (toque.current == null || n < 2) return
    const dx = e.changedTouches[0].clientX - toque.current
    if (Math.abs(dx) > 40) mover(dx < 0 ? 1 : -1)
    toque.current = null
  }

  const { medida, nombre } = titulo(a)
  const aqui = a.existencias[sucursal] || 0
  return (
    <div className="cust" role="dialog" aria-modal="true" aria-label="Vista para el cliente">
      <header>
        <img src="/img/logo_nieto.png" alt="Multillantas Nieto" />
        <button className="btn" onClick={onCerrar} autoFocus><X />Cerrar</button>
      </header>
      <div className="body">
        <div className="galeria">
          <div className="gal-foto" onTouchStart={inicio} onTouchEnd={fin}>
            <Foto key={fotos[i] || 'ph'} src={fotos[i] || a.imagen} alt={`${nombre}, foto ${i + 1}`} className="" tam={120} t="grande" />
            {n > 1 && <>
              <button className="nav izq" onClick={() => mover(-1)} aria-label="Foto anterior"><ChevronLeft /></button>
              <button className="nav der" onClick={() => mover(1)} aria-label="Foto siguiente"><ChevronRight /></button>
              <span className="gal-n">{i + 1} de {n}</span>
            </>}
          </div>
          {n > 1 && (
            <div className="gal-minis" role="tablist" aria-label="Fotos del modelo">
              {fotos.map((f, k) => (
                <button key={f} role="tab" aria-selected={k === i} className={k === i ? 'activa' : ''} onClick={() => setI(k)}>
                  <Foto src={f} alt="" className="" tam={20} t="chica" />
                </button>
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="sz">{medida}</div>
          <div className="nm">{nombre}</div>
          <div className="pr">{dinero(a.precio.pneto)}<small>Precio por pieza{a.precio.iva > 0 ? ', IVA incluido' : ''}{a.precio.usd ? ', en dólares' : ''}</small></div>
          {aqui > 0
            ? <span className="av"><CheckCircle2 />Disponible hoy en {nombreSucursal}</span>
            : a.totalRed > 0 ? <span className="av w"><Truck />Disponible bajo pedido</span>
              : <span className="av w">Consulta disponibilidad</span>}
        </div>
      </div>
      <footer><span>Multillantas Nieto, sucursal {nombreSucursal}</span><span>Precio sujeto a existencia</span></footer>
    </div>
  )
}

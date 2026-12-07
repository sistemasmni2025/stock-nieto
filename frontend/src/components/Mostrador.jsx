import { useEffect, useState } from 'react'
import { ClipboardX, FilePlus2, X } from 'lucide-react'
import { dinero } from '../api'
import { Etiquetas, Foto, Semaforo, StatusPill, statusClase, titulo, verCodigo } from './comun'
import Detalle from './Detalle'

function Renglon({ a, sucursal, seleccionado, onSel, onAgregarCot, enCot, conCodigo }) {
  const { medida, nombre } = titulo(a)
  const aqui = a.existencias[sucursal] || 0
  const n = Object.values(a.existencias).filter(Boolean).length
  const p = a.precio
  return (
    <div className={'item ' + statusClase(a.status)} role="option" tabIndex={0} aria-selected={seleccionado}
      onClick={() => onSel(a.clave)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSel(a.clave) } }}>
      <Foto src={a.imagen} />
      <div className="name">
        <div className="m">{medida}<Etiquetas a={a} /></div>
        <div className="t">{nombre}</div>
        <div className="s">{a.clave}{a.mspn ? `, MSPN ${a.mspn}` : ''}{a.grupo?.clave ? `, grupo ${a.grupo.clave}` : ''}{conCodigo && a.codTra ? `, código ${a.codTra}` : ''} <StatusPill s={a.status} /></div>
      </div>
      <div className="stock">
        {a.totalRed === 0
          ? <><div className="here z"><Semaforo v={a.disponibilidad} />Sin existencia</div><div className="net">{a.sustituto ? 'Tiene sustituto' : a.enProceso ? `${a.enProceso} en proceso` : 'Registra venta caída'}</div></>
          : <><div className={'here' + (aqui ? '' : ' z')}><Semaforo v={a.disponibilidad} />{aqui ? `${aqui} aquí` : 'No hay aquí'}</div>
            <div className="net">{a.totalRed} en {n} {n === 1 ? 'sucursal' : 'sucursales'}</div></>}
      </div>
      <div className="price">
        {(p.descuento > 0 || p.promocion > 0) && <div className="l">{dinero(p.lista * (p.iva > 0 ? 1.16 : 1))}</div>}
        <div className="n">{dinero(p.pneto)}</div>
        {p.usd && <div className="usd">Dlls.</div>}
        {onAgregarCot && <button type="button" className={'mas-cot' + (enCot(a.clave) ? ' en' : '')} title="Agregar a cotización"
          onClick={(e) => { e.stopPropagation(); onAgregarCot(a) }}><FilePlus2 />{enCot(a.clave) ? enCot(a.clave) : 'Cotizar'}</button>}
      </div>
    </div>
  )
}

// Precios según el tipo de cliente y crédito. Es el mismo valor en Inventario
// y Mostrador, y la base de la cotización.
export function PreciosPara({ estado, cambiar, catalogos }) {
  return (
    <div className="precios-para">
      <span>Precios para</span>
      <label>Cliente
        <select value={estado.categ} onChange={(e) => cambiar({ categ: Number(e.target.value) })}>
          {catalogos.categorias.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>
      <label>Crédito
        <select value={estado.cred} onChange={(e) => cambiar({ cred: Number(e.target.value) })}>
          {catalogos.creditos.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </label>
    </div>
  )
}

function Grupo({ titulo: t, color, arts, ...resto }) {
  if (!arts.length) return null
  return (
    <div className="group">
      <h2><span className="dot" style={{ background: color }} />{t} <span className="c">{arts.length}</span></h2>
      <div className="list" role="listbox" aria-label={t}>{arts.map(a => <Renglon key={a.clave} a={a} {...resto} conCodigo={verCodigo(resto.estado)} seleccionado={resto.sel === a.clave} />)}</div>
    </div>
  )
}

export default function Mostrador({ resultado, estado, cambiar, catalogos, sel, setSel, detalle, cargandoDetalle, mostrarSinExist, setMostrarSinExist,
  paginador, onVentaCaida, onMostrarCliente, onVerPdf, onVerImagenes, onAgregarCot, sucCotiza, enCot }) {
  const { articulos, total } = resultado
  const suc = estado.sucursal
  const nomSuc = catalogos.sucursales.find(s => s.clave === suc)?.nombre || suc
  const aqui = articulos.filter(a => (a.existencias[suc] || 0) > 0)
  const otras = articulos.filter(a => !(a.existencias[suc] > 0) && a.totalRed > 0)
  const sin = articulos.filter(a => a.totalRed === 0)

  if (!articulos.length) {
    return (
      <div className="empty">
        <h2>No encontramos esa medida o modelo</h2>
        Revisa lo que escribiste, quita filtros o apaga "Solo con existencia".<br />
        <button className="btn red" onClick={() => onVentaCaida(null)}><ClipboardX />Registrar venta caída de medida no existente</button>
      </div>
    )
  }
  const ocultarSin = estado.conExistencia && !mostrarSinExist
  return (
    <Contenido {...{ articulos, total, aqui, otras, sin, nomSuc, suc, ocultarSin, estado, cambiar, catalogos, sel, setSel, detalle, cargandoDetalle,
      setMostrarSinExist, paginador, onVentaCaida, onMostrarCliente, onVerPdf, onVerImagenes, onAgregarCot, sucCotiza, enCot }} />
  )
}

// En pantallas angostas el detalle no cabe a un lado: se abre como hoja encima
// de la lista solo cuando el usuario toca una llanta.
const ANGOSTA = '(max-width: 1100px)'
function Contenido({ articulos, total, aqui, otras, sin, nomSuc, suc, ocultarSin, estado, cambiar, catalogos, sel, setSel, detalle, cargandoDetalle,
  setMostrarSinExist, paginador, onVentaCaida, onMostrarCliente, onVerPdf, onVerImagenes, onAgregarCot, sucCotiza, enCot }) {
  const [hoja, setHoja] = useState(false)
  const elegir = (clave) => { setSel(clave); setHoja(true) }
  useEffect(() => {
    if (!hoja || !window.matchMedia(ANGOSTA).matches) return
    const esc = (e) => { if (e.key === 'Escape') setHoja(false) }
    document.addEventListener('keydown', esc)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = '' }
  }, [hoja])
  return (
    <div className="split">
      <div>
        <div className="summary">
          <span><b>{total.toLocaleString('es-MX')} {total === 1 ? 'resultado' : 'resultados'}</b>, {aqui.length} con existencia en {nomSuc}{articulos.length < total ? ' en esta página' : ''}</span>
          <select className="selorden" value={estado.orden} onChange={(e) => cambiar({ orden: e.target.value })} aria-label="Ordenar">
            <option value="cat">Orden del catálogo</option>
            <option value="disp">Más existencia primero</option>
            <option value="pa">Precio menor a mayor</option>
            <option value="pd">Precio mayor a menor</option>
          </select>
        </div>
        <PreciosPara estado={estado} cambiar={cambiar} catalogos={catalogos} />
        {sucCotiza && (
          <div className="warnbox otra-suc">
            <span>Estás consultando {nomSuc}. Para cotizar regresa a tu sucursal: los precios de la cotización son los de {sucCotiza.nombre}.</span>
            <button className="btn" onClick={() => cambiar({ sucursal: sucCotiza.clave })}>Volver a {sucCotiza.nombre}</button>
          </div>
        )}
        <Grupo titulo={`Disponible en ${nomSuc}`} color="var(--ok)" arts={aqui} estado={estado} sucursal={suc} sel={sel} onSel={elegir} onAgregarCot={onAgregarCot} enCot={enCot} />
        <Grupo titulo="Disponible en otras sucursales" color="var(--warn)" arts={otras} estado={estado} sucursal={suc} sel={sel} onSel={elegir} onAgregarCot={onAgregarCot} enCot={enCot} />
        {ocultarSin
          ? (sin.length > 0 && <button className="more" onClick={() => setMostrarSinExist(true)}>Mostrar {sin.length} sin existencia (solo en proceso)</button>)
          : <Grupo titulo="Sin existencia" color="var(--none)" arts={sin} estado={estado} sucursal={suc} sel={sel} onSel={elegir} onAgregarCot={onAgregarCot} enCot={enCot} />}
        {paginador}
      </div>
      <aside className={'detail' + (hoja ? ' hoja' : '')} aria-live="polite">
        <div className="hoja-barra"><b>Detalle de la llanta</b><button className="btn" onClick={() => setHoja(false)}><X />Cerrar</button></div>
        <Detalle a={detalle} cargando={cargandoDetalle} estado={estado} catalogos={catalogos}
          onSel={setSel} onVentaCaida={onVentaCaida} onMostrarCliente={onMostrarCliente} onVerPdf={onVerPdf} onVerImagenes={onVerImagenes} onAgregarCot={onAgregarCot} enCot={enCot} />
      </aside>
    </div>
  )
}

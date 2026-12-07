import { useState } from 'react'
import { ClipboardX, FilePlus2, FileText, Presentation } from 'lucide-react'
import { api, dinero } from '../api'
import { Foto, SEMAFORO, Semaforo, STATUS, StatusPill, statusClase, titulo } from './comun'

export default function Detalle({ a, cargando, estado, catalogos, onSel, onVentaCaida, onMostrarCliente, onVerPdf, onVerImagenes, onAgregarCot, enCot }) {
  const [todas, setTodas] = useState(false)
  if (cargando && !a) return <div style={{ padding: 20 }}><div className="skel" style={{ height: 150 }} /><div className="skel" style={{ height: 220, marginTop: 16 }} /></div>
  if (!a) return <div className="empty">Elige una llanta para ver su detalle.</div>

  const { medida, nombre } = titulo(a)
  const p = a.precio
  const suc = estado.sucursal
  const cat = catalogos.categorias.find(c => c.id === estado.categ)?.nombre || 'Piso'
  const cred = catalogos.creditos.find(c => c.id === estado.cred)?.nombre || 'Contado'
  const desact = new Set(catalogos.sucursales.filter(s => s.desactualizada).map(s => s.clave))

  const filas = (a.reservas || catalogos.sucursales.map(s => ({ sucursal: s.clave, nombre: s.nombre, stock: a.existencias[s.clave] || 0 })))
    .map(r => ({ ...r, proceso: (r.ov || 0) + (r.os || 0) + (r.virtual || 0) + (r.evidencias || 0) }))
    .filter(r => todas || r.stock || r.proceso || r.recepcion || r.sucursal === suc)
    .sort((x, y) => (y.sucursal === suc) - (x.sucursal === suc) || y.stock - x.stock)
  const max = Math.max(1, ...filas.map(r => r.stock))
  const sus = a.sustitutoInfo
  const pct = (n) => `${Number(n || 0).toFixed(2)}%`

  return (
    <>
      <div className="d-head">
        {a.imagenes?.length
          ? <button className="foto-btn" onClick={() => onVerImagenes(`${medida} ${nombre}`, a.imagenes)} aria-label="Ver imágenes">
            <Foto src={a.imagen} alt={nombre} className="" tam={48} t="media" />
            {a.imagenes.length > 1 && <span className="cnt">{a.imagenes.length} fotos</span>}
          </button>
          : <Foto src={a.imagen} alt={nombre} className="" tam={48} t="media" />}
        <div>
          <div className="d-size">{medida}</div>
          <div className="d-name">{nombre}</div>
          <div className="d-meta">
            {a.clave}{a.mspn ? `, MSPN ${a.mspn}` : ''}{a.codTra ? `, código ${a.codTra}` : ''} <StatusPill s={a.status} />
            {a.disponibilidad && <>, <Semaforo v={a.disponibilidad} /> {SEMAFORO[a.disponibilidad].toLowerCase()}</>}
          </div>
          <div className="d-actions">
            <button className="btn blue" onClick={() => onMostrarCliente(a)}><Presentation />Mostrar al cliente</button>
            {a.ficha && <button className="btn" onClick={() => onVerPdf(`Ficha técnica, ${medida} ${nombre}`, api.urlFicha(a.clave), a.fichaDoc)}><FileText />Ficha técnica</button>}
            <button className="btn" onClick={() => onVentaCaida(a)}><ClipboardX />Venta caída</button>
            {onAgregarCot && <button className="btn red" onClick={() => onAgregarCot(a)}><FilePlus2 />{enCot(a.clave) ? `En cotización (${enCot(a.clave)}) +1` : 'Agregar a cotización'}</button>}
          </div>
        </div>
      </div>

      {/* Columnas del panel: grupo, status, n. parte, en proceso y por recibir */}
      <dl className="ddatos">
        <div className="g"><dt>Grupo</dt><dd title={`${a.grupo.clave} ${a.grupo.nombre}`}><b>{a.grupo.clave}</b> {a.grupo.nombre}</dd></div>
        <div><dt>Status</dt><dd className={'st ' + statusClase(a.status)}>{STATUS[a.status] || a.status || '–'}</dd></div>
        <div><dt>N. parte</dt><dd>{a.mspn || '–'}</dd></div>
        <div><dt>En proceso</dt><dd>{a.enProceso}</dd></div>
        <div><dt>Por recibir</dt><dd>{a.porRecibir}</dd></div>
      </dl>

      {a.totalRed === 0 && <div className="sec"><div className="callout bad"><span>No hay existencia en ninguna sucursal.{sus ? ' Ofrece el sustituto' : ''}{sus ? ' o registra' : ' Registra'} la venta caída.</span></div></div>}
      {sus && (
        <div className="sec"><h3>{a.totalRed === 0 ? 'Alternativa disponible' : 'Sustituto'}</h3>
          <div className="callout sus">
            <span><b>{titulo(sus).medida} {titulo(sus).nombre}</b><br />{sus.totalRed} en la red, {dinero(sus.precio.pneto)}</span>
            <button className="btn" onClick={() => onSel(sus.clave)}>Ver sustituto</button>
          </div>
        </div>
      )}

      <div className="sec">
        <h3>Precio para cliente {cat.toLowerCase()}, {cred.toLowerCase()}<small>por pieza{p.usd ? ', en dólares' : ''}</small></h3>
        <div className="ladder">
          <span className="k">Precio de lista</span><span className="v">{dinero(p.lista)}</span>
          <span className="k">Descuento {pct(p.descuento)}</span><span className={'v' + (p.descuento > 0 ? ' neg' : '')}>{p.descuento > 0 ? `−${dinero(p.lista * p.descuento / 100)}` : '–'}</span>
          <span className="k">Promoción {pct(p.promocion)}</span><span className={'v' + (p.promocion > 0 ? ' neg' : '')}>{p.promocion > 0 ? 'aplicada' : '–'}</span>
          <span className="k">% NC {pct(p.nc)}</span><span className={'v' + (p.nc > 0 ? ' neg' : '')}>{p.nc > 0 ? 'aplicada' : '–'}</span>
          {p.ncinf > 0 && <><span className="k">NC adicional {pct(p.ncinf)}</span><span className="v">a fin de mes</span></>}
          <span className="k">Precio de venta</span><span className="v">{dinero(p.pventa)}</span>
          <span className="k">IVA {p.iva > 0 ? '16%' : '(no aplica)'}</span><span className="v">{dinero(p.iva)}</span>
          <span className="k tot">Precio neto</span><span className="v tot">{dinero(p.pneto)}</span>
        </div>
        {/* popupnc del panel: la NC informativa no baja el precio, se emite al cierre del mes */}
        {p.ncinf > 0 && <div className="callout nc" style={{ marginTop: 12 }}><span>Para todas tus compras de esta marca en este producto, al finalizar el mes, se emitirá una nota de crédito adicional del <b>{pct(p.ncinf)}</b> por parte de MNI.</span></div>}
        {a.remate && <div className="callout warn" style={{ marginTop: 12 }}><span>Precio de remate vigente: <b>{dinero(a.remate)}</b>{a.precio.iva > 0 ? ' con IVA' : ''}</span></div>}
        {a.descDolares !== 0 && a.descDolares != null && <div className="callout nc" style={{ marginTop: 12 }}><span>Descuento en dólares de la promoción: <b>{a.descDolares}</b></span></div>}
        {a.campana && (
          <div className="callout nc" style={{ marginTop: 12 }}>
            <span>{a.campana.nombre}</span>
            {a.campana.pdf && <button className="btn" onClick={() => onVerPdf(a.campana.nombre, api.urlCampana(a.campana.pdf), 'campana.pdf')}><FileText />Ver campaña</button>}
          </div>
        )}
      </div>

      <div className="sec">
        <h3>¿Dónde hay?<small>{a.totalRed} en total{a.enProceso ? `, ${a.enProceso} en proceso` : ''}{a.porRecibir ? `, ${a.porRecibir} por recibir` : ''}</small></h3>
        <div className="where">
          <div className="w head"><span>Sucursal</span><span /><span style={{ textAlign: 'right' }}>Exist.</span><span style={{ textAlign: 'right' }}>En proceso</span><span style={{ textAlign: 'right' }}>Por recibir</span></div>
          {filas.map(r => (
            <div key={r.sucursal} className={'w' + (r.sucursal === suc ? ' me' : '')}>
              <span>{r.nombre}{desact.has(r.sucursal) && <span className="stale">sin actualizar</span>}</span>
              <span className="bar"><i style={{ width: `${(r.stock / max) * 100}%` }} /></span>
              <span className="wq">{r.stock}</span>
              <span className="sub">{r.proceso || '–'}</span>
              <span className="sub">{r.recepcion || '–'}</span>
            </div>
          ))}
        </div>
        <button className="more" onClick={() => setTodas(!todas)}>{todas ? 'Ver solo sucursales con movimiento' : `Ver las ${catalogos.sucursales.length} sucursales`}</button>
      </div>

      {a.michelinAplica && <div className="sec">
        <h3>Inventario Michelin</h3>
        {a.michelinDisponible
          ? (a.michelin
            ? <div className="boxes"><div className="box"><small>Michelin M5</small><b>{a.michelin.m05}</b></div><div className="box"><small>Michelin M21</small><b>{a.michelin.m21}</b></div></div>
            : <span className="d-meta">Este artículo no está en el inventario Michelin.</span>)
          : <span className="d-meta">Inventario Michelin no disponible en este momento.</span>}
      </div>}
    </>
  )
}

import { useEffect, useRef, useState } from 'react'
import { Boxes, ChevronDown, ClipboardX, FileText, Repeat } from 'lucide-react'
import { api, dinero } from '../api'
import { PreciosPara } from './Mostrador'
import { Foto, StatusPill, statusClase, titulo, verCodigo } from './comun'

function nivel(q, max) {
  if (!q) return ''
  const r = q / max
  return r > 0.66 ? 'h3' : r > 0.33 ? 'h2' : 'h1'
}

const COLS_PROCESO = [['stock', 'Existencia'], ['ov', 'Orden de venta'], ['os', 'Orden servicio'], ['virtual', 'Virtual'], ['evidencias', 'Evidencias'], ['recepcion', 'Proceso recepción']]

// Ventana "En proceso" del panel viejo: todas las sucursales, resaltando lo que trae cantidad.
function Proceso({ a, reservas, error, onCerrar }) {
  const ref = useRef(null)
  const { medida, nombre } = titulo(a)
  const mitad = Math.ceil((reservas?.length || 0) / 2)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="modal proceso" onClose={onCerrar} aria-labelledby="proc-t">
      <div className="mh"><h2 id="proc-t">En proceso</h2><p>{medida} {nombre} ({a.clave})</p></div>
      <div className="proc-w">
        {reservas
          // Dos bloques lado a lado para que quepan todas sin desplazarse.
          ? [reservas.slice(0, mitad), reservas.slice(mitad)].map((bloque, i) => (
            <table key={i}>
              <thead><tr><th scope="col">Sucursal</th>{COLS_PROCESO.map(([k, t]) => <th key={k} scope="col">{t}</th>)}</tr></thead>
              <tbody>{bloque.map(r => (
                <tr key={r.sucursal}><th scope="row">{r.nombre}</th>{COLS_PROCESO.map(([k]) => <td key={k} className={r[k] ? (k === 'stock' ? 'exi' : 'hay') : ''}>{r[k]}</td>)}</tr>
              ))}</tbody>
            </table>))
          : error ? <p className="d-meta">No se pudo cargar el desglose. Cierra y vuelve a abrir la llanta para reintentar.</p>
            : <div className="skel" style={{ height: 300 }} />}
      </div>
      <div className="mf"><button className="btn" onClick={() => ref.current?.close()}>Cerrar</button></div>
    </dialog>
  )
}

// Columnas del grid del panel viejo (Grupo, N. Parte, precios, En proceso).
// Los precios son los de la categoría y crédito elegidos en Mostrador.
function Datos({ a }) {
  const p = a.precio
  const pct = (n) => `${Number(n || 0).toFixed(2)}%`
  const celdas = [
    ['Grupo', <><b>{a.grupo.clave}</b> {a.grupo.nombre}</>, 'g'],
    ['N. parte', a.mspn || '–'],
    ['P. lista', dinero(p.lista)],
    ['Desc.', pct(p.descuento)],
    ['% NC', <>{pct(p.nc)}{p.ncinf > 0 && <span className="nc-adic" title={`Al finalizar el mes se emitirá una nota de crédito adicional del ${pct(p.ncinf)} por parte de MNI.`}> +{pct(p.ncinf)} adic.</span>}</>],
    ['Promo.', pct(p.promocion)],
    ['P. venta', dinero(p.pventa)],
    ['IVA', dinero(p.iva)],
    ['P. neto', <b className="neto">{dinero(p.pneto)}{p.usd ? ' Dlls.' : ''}</b>],
    ['En proceso', a.enProceso],
  ]
  return (
    <dl className={'idatos' + (p.usd ? ' usd' : '')}>
      {celdas.map(([k, v, c]) => <div key={k} className={c || ''}><dt>{k}</dt><dd title={c === 'g' ? `${a.grupo.clave} ${a.grupo.nombre}` : undefined}>{v}</dd></div>)}
    </dl>
  )
}

function Tarjeta({ a, estado, catalogos, max, desact, onBuscar, onVentaCaida, onVerPdf }) {
  const [det, setDet] = useState(null)
  const [error, setError] = useState(false)
  const [abierta, setAbierta] = useState(false)
  const [verProceso, setVerProceso] = useState(false)
  const conProceso = a.enProceso > 0 || a.porRecibir > 0
  const { medida, nombre } = titulo(a)
  // Clic en cualquier parte de la tarjeta la abre o la cierra (menos en botones).
  const alternar = (e) => {
    if (e.target.closest('button, a, select, input, label')) return
    if (window.getSelection()?.toString()) return          // está seleccionando texto
    e.preventDefault()
    const abrir = !abierta
    setAbierta(abrir)
    if (abrir && !det) { setError(false); api.detalle(a.clave, { categ: estado.categ, cred: estado.cred }).then(setDet).catch(() => setError(true)) }
  }
  return (
    <>
    <details className={'icard ' + statusClase(a.status)} open={abierta} onClick={alternar}>
      <summary>
        <Foto src={a.imagen} />
        <div className="name"><div className="m">{medida}</div><div className="t">{nombre}</div><div className="s">{a.clave}{verCodigo(estado) && a.codTra ? `, código ${a.codTra}` : ''}</div><StatusPill s={a.status} /></div>
        <div className="tiles">
          <div className="trow">
            {catalogos.sucursales.map(s => {
              const q = a.existencias[s.clave] || 0
              return (
                <span key={s.clave} className={['tl', nivel(q, max), desact.has(s.clave) ? 'stale' : ''].join(' ')}
                  title={`${s.nombre}: ${q}${desact.has(s.clave) ? ' (sin actualizar)' : ''}`}>
                  <small>{s.clave}</small><b>{q}</b>
                </span>
              )
            })}
          </div>
          <div className="trow">
            <span className={'lbl' + (conProceso ? ' hay' : '')}>En proceso {a.enProceso}, por recibir {a.porRecibir}</span>
            {a.michelinDisponible && a.michelin && <>
              <span className={'tl bod ' + (a.michelin.m05 ? 'h1' : '')} title="Inventario Michelin M5"><small>Mich M5</small><b>{a.michelin.m05}</b></span>
              <span className={'tl bod ' + (a.michelin.m21 ? 'h1' : '')} title="Inventario Michelin M21"><small>Mich M21</small><b>{a.michelin.m21}</b></span>
            </>}
          </div>
        </div>
        <div className="itot"><b>{a.totalRed}</b><small>en la red</small></div>
        <ChevronDown className="chev ic-18" />
        <Datos a={a} />
      </summary>
      <div className="ibody">
        {conProceso && <button className="btn blue" onClick={() => setVerProceso(true)}><Boxes />Proceso</button>}
        {det?.fichaDoc && <button className="btn" onClick={() => onVerPdf(`Ficha técnica, ${medida} ${nombre}`, api.urlFicha(a.clave), det.fichaDoc)}><FileText />Ficha técnica</button>}
        {a.sustituto && <button className="btn" onClick={() => onBuscar(a.sustituto)}><Repeat />Ver sustituto {a.sustituto}</button>}
        <button className="btn" onClick={() => onVentaCaida(a)}><ClipboardX />Registrar venta caída</button>
      </div>
    </details>
    {/* Fuera de <details>: un clic en la ventana no debe cerrar la tarjeta. */}
    {verProceso && <Proceso a={a} reservas={det?.reservas} error={error} onCerrar={() => setVerProceso(false)} />}
    </>
  )
}

// Tarjetas de resumen + encabezado: van en la zona fija (no se pierden al hacer scroll).
export function InventarioResumen({ resultado, estado, cambiar, catalogos }) {
  const { total, resumen } = resultado
  // Como el panel: todas las sucursales (menos 9 y 19), no solo las columnas.
  const desactList = catalogos.sinActualizar || catalogos.sucursales.filter(s => s.desactualizada)
  const r = resumen || {}
  const fmt = (n) => (n || 0).toLocaleString('es-MX')
  return (
    <div className="invres">
      <div className="kpis">
        <div className="kpi me"><small>Artículos</small><b>{fmt(total)}</b></div>
        <div className="kpi"><small>Piezas en toda la red</small><b>{fmt(r.piezasRed)}</b></div>
        <div className="kpi"><small>En proceso</small><b>{fmt(r.enProceso)}</b></div>
        <div className="kpi"><small>Por recibir</small><b>{fmt(r.porRecibir)}</b></div>
        <div className="kpi alert"><small>Sucursales sin actualizar</small>
          <b title={desactList.map(s => s.nombre).join(', ')}>{desactList.length === 0 ? 'Ninguna' : desactList.length <= 3 ? desactList.map(s => s.nombre).join(', ') : `${desactList.length} sucursales`}</b></div>
      </div>
      <div className="invhead">
        <PreciosPara estado={estado} cambiar={cambiar} catalogos={catalogos} />
        <span className="legend">Menos <span className="tl h1" /><span className="tl h2" /><span className="tl h3" /> Más 
          <select className="selorden" style={{ marginLeft: 10 }} value={estado.orden} onChange={(e) => cambiar({ orden: e.target.value })} aria-label="Ordenar">
            <option value="cat">Orden del catálogo</option><option value="disp">Más existencia primero</option><option value="pa">Precio menor a mayor</option><option value="pd">Precio mayor a menor</option>
          </select></span>
      </div>
    </div>
  )
}

export default function Inventario({ resultado, estado, catalogos, paginador, onBuscar, onVentaCaida, onVerPdf }) {
  const { articulos } = resultado
  const desact = new Set(catalogos.sucursales.filter(s => s.desactualizada).map(s => s.clave))
  const max = Math.max(1, ...articulos.flatMap(a => Object.values(a.existencias)))
  return (
    <>
      <div className="inv">
        {articulos.length === 0
          ? <div className="empty">No hay artículos para esta búsqueda.</div>
          : articulos.map(a => <Tarjeta key={a.clave} a={a} estado={estado} catalogos={catalogos} max={max} desact={desact} onBuscar={onBuscar} onVentaCaida={onVentaCaida} onVerPdf={onVerPdf} />)}
      </div>
      {paginador}
    </>
  )
}

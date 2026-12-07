import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Ban, Building2, Car, FileText, Mail, Minus, Plus, Presentation, Save, Search, ShieldCheck, ShoppingBag, Trash2, TriangleAlert, UserRound, UserX, X } from 'lucide-react'
import { api, dinero, mensaje409 } from '../api'
import { useSesion } from '../sesion'
import { Foto, StatusPill, titulo } from './comun'
import { SIN_CLIENTE } from '../cotizacionEstado'

const IMG_SERVICIO = 'img/productos/servicio-llaves.webp'
const pct = (n) => `${Number(n || 0).toFixed(2)}%`

const ETIQ_FUENTE = { erp: 'del ERP', base: 'de la base', manual: 'modificadas por el asesor', mostrador: 'de mostrador' }

function useDebounce(valor, ms = 350) {
  const [v, setV] = useState(valor)
  useEffect(() => { const t = setTimeout(() => setV(valor), ms); return () => clearTimeout(t) }, [valor, ms])
  return v
}

// ---------- Cliente ----------
// El ERP a veces trae varios correos separados o uno truncado: se conserva solo el primero válido.
const primerCorreo = (txt) => String(txt || '').split(/[,;\s]+/).find(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) || ''

function SelectorCliente({ cot, cambiar, nomSuc, catalogos }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const qd = useDebounce(q)
  const nomCat = (id) => catalogos.categorias.find(c => c.id === id)?.nombre || `categoría ${id}`

  useEffect(() => {
    if (!qd.trim()) { setRes(null); setError(''); return }
    const ctl = new AbortController()
    setCargando(true); setError('')
    api.clientesERP(qd.trim(), ctl.signal)
      .then(setRes).catch(e => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => !ctl.signal.aborted && setCargando(false))
    return () => ctl.abort()
  }, [qd])

  const elegir = (c) => {
    cambiar({ cliente: { clave: c.clave, nombre: c.nombre, razon: c.razon, rfc: c.rfc, email: primerCorreo(c.email), telefono: c.telefono, agente: c.agente },
      categoria: c.categoria, diasCredito: c.diasCredito, fuente: 'erp', erpCategoria: c.categoria, erpDiasCredito: c.diasCredito,
      especial: false, motivoCondiciones: '', vehiculo: null, sinVehiculo: false })
    setQ(''); setRes(null)
  }
  const mostrador = () => cambiar({ cliente: { clave: 0, nombre: 'Cliente de mostrador', mostrador: true }, categoria: 1, diasCredito: 0, fuente: 'mostrador',
    erpCategoria: 1, erpDiasCredito: 0, especial: false, motivoCondiciones: '', vehiculo: null, sinVehiculo: false })

  const c = cot.cliente
  return (
    <div className="cz-bloque">
      <h3><UserRound className="ic-18" />Cliente</h3>
      {c ? (
        <div className="cz-cliente">
          <div className="cz-cli-top">
            <div>
              <b>{c.nombre}</b>
              <div className="d-meta">{c.mostrador ? 'Sin datos de cliente' : [`Clave ${c.clave}`, c.rfc && `RFC ${c.rfc}`].filter(Boolean).join(', ')}</div>
              {!c.mostrador && <div className="d-meta">{[c.email, c.telefono].filter(Boolean).join(', ')}</div>}
              {c.agente && <div className="d-meta">Agente en ERP: {c.agente}</div>}
            </div>
            <button className="btn" onClick={() => cambiar(SIN_CLIENTE)}><X />Cambiar</button>
          </div>
          {!c.mostrador && (
            <label className="fl" style={{ marginTop: 8 }}>Correo para enviar la cotización
              <input value={c.email || ''} onChange={(e) => cambiar({ cliente: { ...c, email: e.target.value } })} placeholder="correo@cliente.com" />
            </label>
          )}
        </div>
      ) : (
        <>
          <div className="cz-cli-busca">
            <div className="qbox chica"><Search className="ic-18" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, RFC o clave del cliente" aria-label="Buscar cliente" autoFocus />
            </div>
            <button className="btn" onClick={mostrador}><UserX />Cliente de mostrador</button>
          </div>
          {!res && !cargando && <div className="d-meta" style={{ marginTop: 6 }}>Trae las condiciones del ERP de tu sucursal. Si no está registrado o no quiere dar datos, usa "Cliente de mostrador".</div>}
          {error && <div className="callout bad" style={{ marginTop: 8 }}><span>{error}</span></div>}
          {cargando && <div className="skel" style={{ height: 60, marginTop: 8 }} />}
          {res && !cargando && (
            <div className="cz-resultados">
              {res.clientes.length === 0 ? <div className="d-meta" style={{ padding: 8 }}>No está en el ERP de {nomSuc}. Usa "Cliente de mostrador".</div>
                : res.clientes.map(x => (
                  <button key={x.clave} className="cz-res" onClick={() => elegir(x)}>
                    <b>{x.nombre}</b>
                    <span className="d-meta">{[`Clave ${x.clave}`, x.rfc, nomCat(x.categoria), x.diasCredito ? `${x.diasCredito} días` : 'contado'].filter(Boolean).join(', ')}</span>
                  </button>))}
            </div>
          )}
        </>
      )}

      {c && <>
      <div className="cz-cond">
        <label className="fl">Categoría
          <select value={cot.categoria} disabled={!cot.especial} onChange={(e) => cambiar({ categoria: Number(e.target.value) })}>
            {catalogos.categorias.map(x => <option key={x.id} value={x.id}>{x.nombre}</option>)}
          </select>
        </label>
        <label className="fl">Crédito
          <select value={cot.diasCredito} disabled={!cot.especial} onChange={(e) => cambiar({ diasCredito: Number(e.target.value) })}>
            {[...new Set([0, 15, 30, 45, 60, cot.diasCredito])].sort((a, b) => a - b).map(d => <option key={d} value={d}>{d ? `${d} días` : 'Contado'}</option>)}
          </select>
        </label>
      </div>
      {!cot.especial ? (
        <div className="cz-cond-pie">
          <div className={'cz-fuente ' + cot.fuente}>
            Condiciones {ETIQ_FUENTE[cot.fuente] || ''}{cot.fuente === 'erp' && nomSuc ? ` de ${nomSuc}` : ''}
          </div>
          <button className="more" onClick={() => cambiar({ especial: true })}>Solicitar condiciones especiales</button>
        </div>
      ) : (
        <div className="cz-especial">
          <b>Condiciones especiales</b>
          <span className="d-meta">Del ERP: {catalogos.categorias.find(x => x.id === cot.erpCategoria)?.nombre || 'Piso'}, {cot.erpDiasCredito ? `${cot.erpDiasCredito} días` : 'contado'}. {cot.auditoria?.autorizada ? `Condiciones especiales autorizadas por ${cot.auditoria.autorizo}.` : 'La cotización quedará sujeta a autorización y no se podrá enviar al cliente hasta autorizarla.'}</span>
          <label className="fl">Motivo (obligatorio)
            <input value={cot.motivoCondiciones} onChange={(e) => cambiar({ motivoCondiciones: e.target.value })} maxLength={300} placeholder="Ej. cliente con convenio de flotilla" />
          </label>
          <button className="more" onClick={() => cambiar({ especial: false, motivoCondiciones: '', categoria: cot.erpCategoria, diasCredito: cot.erpDiasCredito })}>Usar las condiciones del ERP</button>
        </div>
      )}
      <label className="fl" style={{ marginTop: 10 }}>Notas para el cliente
        <input value={cot.notas} onChange={(e) => cambiar({ notas: e.target.value })} maxLength={500} placeholder="Opcional" />
      </label>
      </>}
    </div>
  )
}

// ---------- Vehículo ----------
function Vehiculo({ cot, cambiar }) {
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')
  const clave = cot.cliente && !cot.cliente.mostrador ? cot.cliente.clave : 0
  useEffect(() => {
    if (!clave) { setLista([]); return }
    let vigente = true
    setLista(null); setError('')
    api.vehiculosERP(clave).then(r => { if (vigente) setLista(r.vehiculos) }).catch(e => { if (vigente) { setError(e.message); setLista([]) } })
    return () => { vigente = false }
  }, [clave])
  const v = cot.vehiculo
  return (
    <div className="cz-bloque">
      <h3><Car className="ic-18" />Vehículo</h3>
      {v ? (
        <div className="cz-cliente"><div className="cz-cli-top">
          <div><b>{[v.marca, v.modelo, v.anio || ''].filter(Boolean).join(' ')}</b><div className="d-meta">Placas {v.placas}{v.color ? `, ${v.color}` : ''}</div></div>
          <button className="btn" onClick={() => cambiar({ vehiculo: null })}><X />Cambiar</button>
        </div></div>
      ) : cot.sinVehiculo ? (
        <div className="cz-cli-top"><span className="d-meta">Sin vehículo (llantas sueltas)</span><button className="more" onClick={() => cambiar({ sinVehiculo: false })}>Elegir vehículo</button></div>
      ) : (
        <>
          {lista === null && <div className="skel" style={{ height: 50 }} />}
          {error && <div className="callout bad"><span>{error}</span></div>}
          {lista && lista.length > 0 && (
            <div className="cz-resultados">{lista.map(x => (
              <button key={x.placas + x.modelo + x.anio} className="cz-res" onClick={() => cambiar({ vehiculo: x, sinVehiculo: false })}>
                <b>{x.placas}</b><span className="d-meta">{[x.marca, x.modelo, x.anio || '', x.color].filter(Boolean).join(' ')}</span>
              </button>))}</div>
          )}
          {lista && lista.length === 0 && !error && (clave
            ? <div className="d-meta">El cliente no tiene vehículos registrados en el ERP. Si es un vehículo nuevo, regístralo en la app de servicio.</div>
            : <div className="d-meta">Un cliente de mostrador no tiene vehículos en el ERP.</div>)}
          <button className="more" onClick={() => cambiar({ sinVehiculo: true, vehiculo: null })}>Sin vehículo (llantas sueltas)</button>
        </>
      )}
      <div className="cz-cond" style={{ marginTop: 10 }}>
        <label className="fl">Kilometraje<input value={cot.km} inputMode="numeric" onChange={(e) => cambiar({ km: e.target.value.replace(/[^\d]/g, '').slice(0, 7) })} placeholder="Opcional" /></label>
        <label className="fl">Observaciones<input value={cot.observaciones} onChange={(e) => cambiar({ observaciones: e.target.value })} maxLength={500} placeholder="Económico, notas del vehículo" /></label>
      </div>
    </div>
  )
}

// ---------- Agregar llantas, accesorios y servicios sin salir ----------
const MODOS = [['llantas', 'Llantas'], ['accesorios', 'Accesorios'], ['servicio', 'Servicio']]

// Para buscar sin acentos ni mayúsculas.
const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
const SRV_VACIO = { clave: '', descripcion: '', cantidad: 1, precio: '' }

function AgregarRapido({ cot, agregar, agregarServicio, sucursal, modo }) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState([])
  const [srv, setSrv] = useState(SRV_VACIO)
  const [libre, setLibre] = useState(false)
  const [catalogo, setCatalogo] = useState(null)
  const [errCat, setErrCat] = useState('')
  const qd = useDebounce(q)
  // El catálogo trae los precios de la sucursal de la sesión.
  useEffect(() => { setCatalogo(null); setErrCat('') }, [sucursal])
  useEffect(() => {
    if (modo !== 'servicio' || catalogo) return
    api.servicios().then(r => setCatalogo(r.servicios)).catch(e => { setErrCat(e.message); setCatalogo([]) })
  }, [modo, catalogo])
  const encontrados = useMemo(() => {
    if (modo !== 'servicio' || !catalogo || !q.trim()) return []
    const palabras = norm(q).split(/\s+/).filter(Boolean)
    return catalogo.filter(s => palabras.every(w => norm(`${s.clave} ${s.descripcion} ${s.area || ''} ${s.tipo}`).includes(w))).slice(0, 12)
  }, [modo, catalogo, q])
  const elegirServicio = (s) => {
    setQ('')
    if (s.abierto) { setSrv({ ...SRV_VACIO, clave: s.clave, descripcion: s.descripcion }); setLibre(true); return }
    agregarServicio({ clave: s.clave, descripcion: s.descripcion, cantidad: 1, precio: s.precio })
  }
  useEffect(() => {
    if (modo === 'servicio' || qd.trim().length < 2) { setRes([]); return }
    const ctl = new AbortController()
    api.buscar({ q: qd.trim(), limit: 8, categ: cot.categoria, cred: cot.diasCredito, suc: sucursal, clase: modo === 'accesorios' ? 'accesorios' : '' }, ctl.signal)
      .then(r => setRes(r.articulos)).catch(() => {})
    return () => ctl.abort()
  }, [qd, modo, cot.categoria, cot.diasCredito, sucursal])
  useEffect(() => { setQ(''); setRes([]); setLibre(false) }, [modo])
  const okSrv = srv.descripcion.trim() && Number(srv.precio) > 0 && Number(srv.cantidad) >= 1
  return (
    <div className="cz-agregar">
      {modo !== 'servicio' || !libre ? (
        <div className="qbox chica"><Plus className="ic-18" />
          <input value={q} onChange={(e) => setQ(e.target.value)}
            placeholder={modo === 'servicio' ? 'Agregar servicio o paquete: alineación, balanceo, servicio mayor…' : modo === 'accesorios' ? 'Agregar accesorio: válvula, parche, clave…' : 'Agregar llanta: medida, clave o modelo'}
            aria-label={modo === 'servicio' ? 'Agregar servicio' : modo === 'accesorios' ? 'Agregar accesorio' : 'Agregar llanta'} />
        </div>
      ) : (
        <div className="cz-servicio">
          <input value={srv.descripcion} maxLength={100} onChange={(e) => setSrv({ ...srv, descripcion: e.target.value })} placeholder="Servicio: balanceo, montaje, alineación…" aria-label="Descripción del servicio" autoFocus />
          <input value={srv.cantidad} inputMode="numeric" onChange={(e) => setSrv({ ...srv, cantidad: e.target.value.replace(/\D/g, '') })} aria-label="Cantidad" />
          <input value={srv.precio} inputMode="decimal" onChange={(e) => setSrv({ ...srv, precio: e.target.value.replace(/[^\d.]/g, '') })} placeholder="Precio sin IVA" aria-label="Precio sin IVA" />
          <button className="btn blue" disabled={!okSrv} onClick={() => { agregarServicio({ clave: srv.clave, descripcion: srv.descripcion.trim(), cantidad: parseInt(srv.cantidad, 10), precio: Math.round(Number(srv.precio) * 100) / 100 }); setSrv(SRV_VACIO); setLibre(false) }}><Plus />Agregar</button>
          <span className="d-meta">{srv.clave ? `${srv.clave}: precio abierto, escríbelo sin IVA.` : 'Servicio fuera del catálogo: precio capturado por el asesor, sin IVA.'}{' '}
            <button className="more" onClick={() => { setSrv(SRV_VACIO); setLibre(false) }}>Volver al catálogo</button></span>
        </div>
      )}
      {modo === 'servicio' && !libre && (
        <div className="d-meta cz-srv-pie">
          {errCat ? <span className="falta">No se pudo cargar el catálogo: {errCat}</span>
            : catalogo && !catalogo.length ? 'Tu sucursal no tiene servicios en el catálogo.'
            : 'Precios sin IVA del catálogo de servicios de tu sucursal.'}{' '}
          <button className="more" onClick={() => { setSrv(SRV_VACIO); setLibre(true) }}>Servicio que no está en el catálogo</button>
        </div>
      )}
      {encontrados.length > 0 && (
        <div className="cz-resultados flota">
          {encontrados.map(s => (
            <button key={s.clave} className="cz-res fila" onClick={() => elegirServicio(s)}>
              <span className="tag">{s.tipo === 'paquete' ? 'Paquete' : s.area || 'Servicio'}</span>
              <span><b>{s.descripcion}</b><br /><span className="d-meta">{s.clave}{s.incluye?.length ? `, incluye ${s.incluye.map(x => `${x.cantidad > 1 ? x.cantidad + ' ' : ''}${x.descripcion.toLowerCase()}`).join(', ')}` : ''}</span></span>
              <b>{s.abierto ? 'Precio abierto' : dinero(s.precio)}</b>
            </button>
          ))}
        </div>
      )}
      {modo === 'servicio' && catalogo && q.trim() && !encontrados.length && (
        <div className="d-meta" style={{ marginTop: 6 }}>Sin resultados en el catálogo. Usa "Servicio que no está en el catálogo".</div>
      )}
      {res.length > 0 && (
        <div className="cz-resultados flota">
          {res.map(a => {
            const { medida, nombre } = titulo(a)
            return (
              <button key={a.clave} className="cz-res fila" onClick={() => { agregar(a, 1, modo === 'accesorios' ? 'accesorio' : undefined); setQ(''); setRes([]) }}>
                <Foto src={a.imagen} className="mini" tam={16} />
                <span><b>{medida}</b> {nombre}<br /><span className="d-meta">{a.clave}, {a.existencias[sucursal] || 0} aquí, {a.totalRed} en red</span></span>
                <b>{dinero(a.precio.pneto)}</b>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ---------- Pantalla ----------
// Al cerrar o perder la sesión `yo` es null un instante antes de que App regrese a Inventario.
export default function Cotizador(props) {
  const { yo } = useSesion()
  return yo ? <PantallaCotizador {...props} /> : null
}

function PantallaCotizador({ cotiz, catalogos, preciosPara, onVolver, onMisCotizaciones, onVerPdf, onAvisar }) {
  const { cot, agregar, agregarServicio, cambiarCantidad, quitar, cambiar, nueva } = cotiz
  // Quien cotiza es el usuario de la sesión; la sucursal de la cotización es la de la sesión.
  const { yo } = useSesion()
  const suc = yo?.sucursales.find(s => s.sucursalId === yo.sucursalId)
  const sucursal = suc?.clave || ''
  const nomSuc = suc?.nombre || ''
  // Una cotización ya guardada conserva a quien la hizo, aunque la abra un gerente.
  const quien = cot.id && cot.asesor?.nombre ? cot.asesor.nombre : yo.usuario.nombreCompleto
  const puedeAutorizar = yo?.usuario.rol === 'gerente' || yo?.usuario.rol === 'admin'
  const nomCat = (id) => catalogos.categorias.find(c => c.id === id)?.nombre || `categoría ${id}`
  const nomCred = (d) => (Number(d) ? `${d} días` : 'contado')
  const [calc, setCalc] = useState(null)
  const [calculando, setCalculando] = useState(false)
  const [errores, setErrores] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [correo, setCorreo] = useState(false)
  const [cliente, setCliente] = useState(false)
  const [confirmar, setConfirmar] = useState(null)   // 'descartar' | 'nueva'
  const [modo, setModo] = useState('llantas')
  const descartada = cot.estado === 'cancelada'
  const porAutorizar = cot.especial && !cot.auditoria?.autorizada

  // Partidas tal como las recibe el servidor: los servicios llevan descripción y precio; los artículos, clave.
  const partidasApi = () => cot.partidas.map(p => (p.tipo === 'servicio'
    ? { tipo: 'servicio', clave: p.clave, descripcion: p.descripcion, cantidad: p.cantidad, precio: p.precio }
    : { tipo: p.tipo, clave: p.clave, cantidad: p.cantidad }))
  const firma = useMemo(() => JSON.stringify([cot.partidas.map(p => [p.tipo, p.clave, p.descripcion, p.cantidad, p.precio]), cot.categoria, cot.diasCredito, sucursal]), [cot.partidas, cot.categoria, cot.diasCredito, sucursal])
  useEffect(() => {
    if (!cot.partidas.length) { setCalc(null); return }
    const ctl = new AbortController()
    setCalculando(true)
    const t = setTimeout(() => {
      api.calcularCotizacion({ partidas: partidasApi(), categoria: cot.categoria, diasCredito: cot.diasCredito }, ctl.signal)
        .then(setCalc).catch(() => {}).finally(() => !ctl.signal.aborted && setCalculando(false))
    }, 250)
    return () => { clearTimeout(t); ctl.abort() }
  }, [firma]) // eslint-disable-line react-hooks/exhaustive-deps

  // Cualquier cambio después de guardar deja la cotización "con cambios sin guardar".
  const guardadaFirma = useRef(null)
  const firmaActual = firma + JSON.stringify([cot.cliente?.clave, cot.cliente?.email, cot.notas, cot.vehiculo?.placas, cot.sinVehiculo, cot.km, cot.observaciones, cot.especial, cot.motivoCondiciones])
  // Al abrir una cotización guardada, su estado actual es el "guardado".
  useEffect(() => { if (cot.id) guardadaFirma.current = firmaActual }, [cot.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const sinGuardar = cot.id && guardadaFirma.current !== firmaActual

  const guardar = async () => {
    setGuardando(true); setErrores({})
    try {
      const r = await api.guardarCotizacion({
        id: cot.id, categoria: cot.categoria, diasCredito: cot.diasCredito, fuente: cot.fuente, notas: cot.notas,
        motivoCondiciones: cot.especial ? cot.motivoCondiciones : '',
        cliente: cot.cliente || {}, partidas: partidasApi(),
        vehiculo: cot.sinVehiculo ? null : cot.vehiculo, km: cot.km, observaciones: cot.observaciones,
      })
      if (r.estado === 409) { setErrores({ general: mensaje409(r) }); return null }   // vendida o descartada: no se toca el estado
      cambiar({ id: r.cotizacion.id, folio: r.cotizacion.folio, estado: r.cotizacion.estado, auditoria: r.cotizacion.auditoria })
      guardadaFirma.current = firmaActual
      onAvisar(`Cotización ${r.cotizacion.folio} guardada`)
      return r.cotizacion
    } catch (e) {
      setErrores(e.datos?.errores || { general: e.message })
      return null
    } finally { setGuardando(false) }
  }
  const [autorizando, setAutorizando] = useState(false)
  const autorizar = async () => {
    setAutorizando(true); setErrores({})
    try {
      const r = await api.autorizarCotizacion(cot.id)
      if (r.estado === 409) { setErrores({ general: mensaje409(r) }); return }
      cambiar({ auditoria: r.cotizacion.auditoria })
      onAvisar(`Condiciones de ${cot.folio} autorizadas`)
    } catch (e) { setErrores({ general: e.message }) } finally { setAutorizando(false) }
  }
  const asegurarGuardada = async () => (cot.id && !sinGuardar ? { id: cot.id, folio: cot.folio } : await guardar())

  const lineas = calc?.lineas || []
  const porClave = new Map(lineas.filter(l => l.tipo !== 'servicio').map(l => [l.clave, l]))
  const servicios = lineas.filter(l => l.tipo === 'servicio')
  const partidasServicio = cot.partidas.filter(x => x.tipo === 'servicio')
  const lineaDe = (p) => (p.tipo === 'servicio' ? servicios[partidasServicio.indexOf(p)] : porClave.get(p.clave))
  const t = calc?.totales
  return (
    <div className="cz">
      <div className="cz-barra">
        <button className="btn" onClick={onVolver}><ArrowLeft />Seguir buscando</button>
        <div className="cz-titulo">
          <h2>{cot.folio ? `Cotización ${cot.folio}` : 'Nueva cotización'}{descartada ? <span className="tag out" style={{ marginLeft: 8 }}>Descartada</span> : sinGuardar && <span className="tag warn" style={{ marginLeft: 8 }}>Cambios sin guardar</span>}</h2>
          <span className="d-meta">Sucursal {nomSuc}, cotiza {quien}</span>
          {!cot.id && !suc?.clavePiso && <span className="cz-aviso"><TriangleAlert />Sin clave de asesor de piso en esta sucursal; pídele al administrador que la registre.</span>}
        </div>
        <div className="cz-barra-der">
          <button className="btn" onClick={onMisCotizaciones}><FileText />Mis cotizaciones</button>
          <button className="btn" onClick={() => (cot.partidas.length && (!cot.id || sinGuardar) && !descartada ? setConfirmar('nueva') : nueva())}><Plus />Nueva</button>
        </div>
      </div>

      {descartada && (
        <div className="banner" style={{ marginBottom: 14 }}>
          <span>Esta cotización fue descartada{cot.motivoCancelacion ? `: ${cot.motivoCancelacion}` : ''}. Solo se puede consultar o ver su PDF.</span>
          <button className="btn" onClick={nueva}><Plus />Nueva cotización</button>
        </div>
      )}
      {!descartada && cot.auditoria?.especiales && !cot.auditoria.autorizada && (
        <div className="banner warn" style={{ marginBottom: 14 }}>
          <span>Condiciones especiales por autorizar{cot.auditoria.motivo ? `: ${cot.auditoria.motivo}` : ''}. No se puede enviar al cliente hasta que se autorice.</span>
          {puedeAutorizar && cot.id && <button className="btn" disabled={autorizando} onClick={autorizar}><ShieldCheck />{autorizando ? 'Autorizando…' : 'Autorizar condiciones'}</button>}
        </div>
      )}
      {/* La cotización usa las condiciones del cliente, no las de "Precios para". */}
      {!descartada && cot.partidas.length > 0 && cot.cliente && preciosPara && (preciosPara.categ !== cot.categoria || preciosPara.cred !== cot.diasCredito) && (
        <div className="banner info" style={{ marginBottom: 14 }}>
          <span>Esta cotización usa las condiciones {cot.cliente && !cot.cliente.mostrador ? 'del cliente' : 'de mostrador'}: <b>{nomCat(cot.categoria)}, {nomCred(cot.diasCredito)}</b>.
            En Inventario y Mostrador tienes "Precios para" {nomCat(preciosPara.categ)}, {nomCred(preciosPara.cred)}; esos precios no aplican aquí.</span>
        </div>
      )}
      <div className="cz-grid">
        <div className="cz-main">
          <section className={'cz-card cz-quien' + (cot.cliente ? ' dos' : '')}>
            <SelectorCliente cot={cot} cambiar={cambiar} nomSuc={nomSuc} catalogos={catalogos} />
            {cot.cliente && <Vehiculo cot={cot} cambiar={cambiar} />}
          </section>

          <section className="cz-card">
            <div className="cz-cab">
              <h3><ShoppingBag className="ic-18" />Partidas <span className="c">{cot.partidas.length}</span></h3>
              <div className="cz-modos" role="tablist" aria-label="Qué agregar">
                {MODOS.map(([v, n]) => <button key={v} role="tab" aria-selected={modo === v} className={modo === v ? 'on' : ''} onClick={() => setModo(v)}>{n}</button>)}
              </div>
            </div>
            <AgregarRapido cot={cot} agregar={agregar} agregarServicio={agregarServicio} sucursal={sucursal} modo={modo} />
            {cot.partidas.length === 0 ? (
              <div className="cz-vacio">
                <ShoppingBag />
                <b>Aún no hay partidas</b>
                <span>Busca arriba por medida, clave o modelo, o usa "Agregar a cotización" desde Mostrador.</span>
              </div>
            ) : (
              <table className="cz-tabla partidas">
                <thead><tr><th /><th className="l">Concepto</th><th>Existencia</th><th>Cantidad</th><th>P. lista</th><th>Desc.</th><th>Promo.</th><th>% NC</th><th>P. neto</th><th>Importe</th><th /></tr></thead>
                <tbody>
                  {cot.partidas.map(p => {
                    const l = lineaDe(p)
                    const srv = p.tipo === 'servicio'
                    const { medida, nombre } = srv ? { medida: '', nombre: p.descripcion } : titulo(l || { descripcion: p.descripcion, clave: p.clave, marca: {} })
                    const falta = !srv && l && l.existenciaSucursal < p.cantidad
                    return (
                      <tr key={p.id}>
                        <td><Foto src={srv ? IMG_SERVICIO : l?.imagen || p.imagen} className="mini" tam={16} /></td>
                        <td className="l">{srv ? <><span className="tag">Servicio</span> {l?.descripcion || p.descripcion}{p.clave && <div className="d-meta">{p.clave}</div>}</> : <><b>{medida}</b> {nombre}</>}
                          {!srv && <div className="d-meta">{p.clave}{l?.mspn ? `, N. parte ${l.mspn}` : ''}{l?.grupo?.clave ? `, grupo ${l.grupo.clave}` : ''} {l && <StatusPill s={l.status} />}</div>}</td>
                        <td>{srv ? '—' : l ? <span className={falta ? 'falta' : ''}>{l.existenciaSucursal} aquí<br /><span className="d-meta">{l.existenciaRed} red</span></span> : '…'}</td>
                        <td>
                          <div className="stepper">
                            <button onClick={() => cambiarCantidad(p.id, p.cantidad - 1)} aria-label="Menos"><Minus /></button>
                            <input value={p.cantidad} inputMode="numeric" onChange={(e) => cambiarCantidad(p.id, parseInt(e.target.value.replace(/\D/g, ''), 10))} aria-label="Cantidad" />
                            <button onClick={() => cambiarCantidad(p.id, p.cantidad + 1)} aria-label="Más"><Plus /></button>
                          </div>
                        </td>
                        <td className="d-meta">{l ? dinero(l.precio.lista) : '…'}</td>
                        <td className="pc">{l ? pct(l.precio.descuento) : ''}</td>
                        <td className="pc">{l ? pct(l.precio.promocion) : ''}</td>
                        <td className="pc">{l ? pct(l.precio.nc) : ''}</td>
                        <td>{l ? dinero(l.precio.pneto) : '…'}{l?.precio.usd ? ' Dlls.' : ''}</td>
                        <td><b>{l ? dinero(l.importe) : '…'}</b></td>
                        <td><button className="pb" onClick={() => quitar(p.id)} aria-label={`Quitar ${p.clave || p.descripcion}`}><Trash2 /></button></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            {calc?.faltantes?.length > 0 && <div className="callout bad"><span>No existen en el catálogo: {calc.faltantes.join(', ')}. Quítalas.</span></div>}
          </section>
        </div>

        <aside className="cz-lado">
          <section className="cz-card cz-totales">
            <h3>Resumen</h3>
            <div className="cz-res-cli">
              <span className="d-meta">Cliente</span>
              <b>{cot.cliente ? cot.cliente.nombre : 'Sin elegir'}</b>
              {cot.cliente && <span className="d-meta">{nomCat(cot.categoria)}, {nomCred(cot.diasCredito)}</span>}
            </div>
            <div className="ladder">
              <span className="k">Piezas</span><span className="v">{t ? t.piezas : 0}</span>
              <span className="k">Subtotal</span><span className="v">{dinero(t?.subtotal)}</span>
              <span className="k">IVA</span><span className="v">{dinero(t?.iva)}</span>
              <span className="k tot">Total</span><span className="v tot" style={{ opacity: calculando ? 0.5 : 1 }}>{dinero(t?.total)}</span>
            </div>
            {Object.entries(errores).map(([k, v]) => <div key={k} className="callout bad" style={{ marginTop: 8 }}><span>{v}</span></div>)}
            {!descartada && cot.partidas.length > 0 && !cot.cliente && <div className="d-meta" style={{ marginTop: 10 }}>Para guardar, elige el cliente o "Cliente de mostrador".</div>}
            <div className="cz-acciones">
              <button className="btn blue grande" disabled={guardando || !cot.partidas.length || descartada || !cot.cliente || (cot.especial && !cot.motivoCondiciones.trim())} onClick={guardar}><Save />{guardando ? 'Guardando…' : cot.id ? 'Guardar cambios' : 'Guardar cotización'}</button>
              <div className="cz-acc2">
                <button className="btn" disabled={!cot.partidas.length || guardando || !cot.cliente} onClick={async () => { const c = await asegurarGuardada(); if (c) onVerPdf(`Cotización ${c.folio}`, api.urlPdfCotizacion(c.id), `${c.folio}.pdf`) }}><FileText />PDF</button>
                <button className="btn" disabled={!cot.partidas.length || !calc} title="Mostrar al cliente" onClick={() => setCliente(true)}><Presentation />Mostrar</button>
                <button className="btn" disabled={!cot.partidas.length || guardando || cot.cliente?.mostrador || !cot.cliente || descartada || porAutorizar} title={porAutorizar ? 'Condiciones especiales: requiere autorización antes de enviar' : 'Enviar por correo'} onClick={async () => { const c = await asegurarGuardada(); if (c) setCorreo(true) }}><Mail />Correo</button>
              </div>
              <div className="cz-acc3">
                <button className="btn vender" disabled title="Pendiente: definir el procedimiento de venta"><Building2 />Vender</button>
                <button className="btn descartar" disabled={!cot.partidas.length || descartada} onClick={() => setConfirmar('descartar')}><Ban />Descartar</button>
              </div>
            </div>
          </section>
        </aside>
      </div>

      {confirmar && (
        <Confirmar
          titulo={confirmar === 'nueva' ? 'Empezar una cotización nueva' : `Descartar ${cot.folio ? `la cotización ${cot.folio}` : 'esta cotización'}`}
          mensaje={confirmar === 'nueva'
            ? 'La cotización actual tiene cambios sin guardar y se perderán.'
            : cot.id ? 'Quedará marcada como descartada en Mis cotizaciones (no se borra) y ya no se podrá modificar.' : 'Se quitarán todas las llantas y el cliente. Esta cotización no se ha guardado.'}
          conMotivo={confirmar === 'descartar' && !!cot.id}
          accion={confirmar === 'nueva' ? 'Empezar nueva' : 'Descartar'}
          onCerrar={() => setConfirmar(null)}
          onConfirmar={async (motivo) => {
            if (confirmar === 'descartar' && cot.id) {
              const r = await api.descartarCotizacion(cot.id, motivo)
              if (r.estado === 409) throw new Error(mensaje409(r))   // el modal lo muestra y no descarta el borrador
              onAvisar(`Cotización ${cot.folio} descartada`)
            } else if (confirmar === 'descartar') onAvisar('Cotización descartada')
            nueva(); setConfirmar(null)
          }} />
      )}
      {correo && <CorreoModal cot={cot} onCerrar={() => setCorreo(false)} onEnviado={(r) => { setCorreo(false); onAvisar(r.prueba ? `Enviada en modo prueba a ${r.enviadoA}` : `Cotización enviada a ${r.enviadoA}`) }} />}
      {cliente && calc && <MostrarCotizacion cot={cot} calc={calc} nombreSucursal={nomSuc} onCerrar={() => setCliente(false)} />}
    </div>
  )
}

function Confirmar({ titulo, mensaje, conMotivo, accion, onCerrar, onConfirmar }) {
  const ref = useRef(null)
  const [motivo, setMotivo] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  const ok = async (e) => {
    e.preventDefault(); setTrabajando(true); setError('')
    try { await onConfirmar(motivo.trim()) } catch (err) { setError(err.message); setTrabajando(false) }
  }
  return (
    <dialog className="modal" ref={ref} onClose={onCerrar}>
      <form onSubmit={ok}>
        <div className="mh"><h2>{titulo}</h2><p>{mensaje}</p></div>
        {(conMotivo || error) && (
          <div className="mb">
            {conMotivo && <label className="fl full">Motivo (opcional)<input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Ej. el cliente compró en otro lado" autoFocus /></label>}
            {error && <div className="warnbox" style={{ background: 'var(--bad-bg)', color: '#7B1A1A' }}>{error}</div>}
          </div>
        )}
        <div className="mf">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancelar</button>
          <button type="submit" className="btn red" disabled={trabajando}>{trabajando ? 'Un momento…' : accion}</button>
        </div>
      </form>
    </dialog>
  )
}

function CorreoModal({ cot, onCerrar, onEnviado }) {
  const ref = useRef(null)
  const [para, setPara] = useState(cot.cliente?.email || '')
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  const enviar = async (e) => {
    e.preventDefault(); setEnviando(true); setError('')
    try {
      const r = await api.enviarCotizacion(cot.id, { para, nota })
      if (r.estado === 409) setError(mensaje409(r)); else onEnviado(r)
    } catch (err) { setError(err.message) } finally { setEnviando(false) }
  }
  return (
    <dialog className="modal" ref={ref} onClose={onCerrar}>
      <form onSubmit={enviar}>
        <div className="mh"><h2>Enviar cotización {cot.folio}</h2><p>Se envía el PDF adjunto.</p></div>
        <div className="mb">
          <label className="fl full">Correo del cliente<input type="email" value={para} onChange={(e) => setPara(e.target.value)} required /></label>
          <label className="fl full">Mensaje (opcional)<input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} /></label>
          {error && <div className="warnbox" style={{ background: 'var(--bad-bg)', color: '#7B1A1A' }}>{error}</div>}
        </div>
        <div className="mf">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>Cancelar</button>
          <button type="submit" className="btn blue" disabled={enviando}><Mail />{enviando ? 'Enviando…' : 'Enviar'}</button>
        </div>
      </form>
    </dialog>
  )
}

function MostrarCotizacion({ cot, calc, nombreSucursal, onCerrar }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onCerrar() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onCerrar])
  return (
    <div className="cust" role="dialog" aria-modal="true" aria-label="Cotización para el cliente">
      <header>
        <img src="img/logo_nieto.png" alt="Multillantas Nieto" />
        <button className="btn" onClick={onCerrar} autoFocus><X />Cerrar</button>
      </header>
      <div className="cust-cot">
        <div className="cc-cab">
          <div><span className="d-meta">Cotización {cot.folio || '(sin guardar)'}</span><h2>{cot.cliente?.nombre || 'Cliente'}</h2></div>
          <div className="cc-cond">{cot.diasCredito ? `Crédito ${cot.diasCredito} días` : 'Contado'}</div>
        </div>
        <div className="cc-lista">
          {calc.lineas.map((l, i) => {
            const srv = l.tipo === 'servicio'
            const { medida, nombre } = srv ? { medida: 'Servicio', nombre: l.descripcion } : titulo(l)
            return (
              <div key={srv ? `s${i}` : l.clave} className="cc-item">
                <Foto src={srv ? IMG_SERVICIO : l.imagen} className="" t="media" tam={40} />
                <div><div className="cc-med">{medida}</div><div className="cc-nom">{nombre}</div><div className="d-meta">{l.cantidad} {l.cantidad === 1 ? 'pieza' : 'piezas'} de {dinero(l.precio.pneto)}</div></div>
                <div className="cc-imp">{dinero(l.importe)}</div>
              </div>
            )
          })}
        </div>
        <div className="cc-total"><span>Total, IVA incluido</span><b>{dinero(calc.totales.total)}</b></div>
      </div>
      <footer><span>Multillantas Nieto, sucursal {nombreSucursal}</span><span>Precios sujetos a existencia</span></footer>
    </div>
  )
}

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { api } from './api'
import { useSesion } from './sesion'
import Login from './components/Login'
import Encabezado from './components/Encabezado'
import Franja from './components/Franja'
import Filtros from './components/Filtros'
import Mostrador from './components/Mostrador'
import Inventario, { InventarioResumen } from './components/Inventario'
import Paginador from './components/Paginador'
import { VisorImagenes, VisorPdf } from './components/Visores'
import MostrarCliente from './components/MostrarCliente'
import VentaCaida from './components/VentaCaida'
import Cotizador from './components/Cotizador'
import MisCotizaciones from './components/MisCotizaciones'
import MiPerfil from './components/MiPerfil'
import Usuarios from './components/Usuarios'
import { useCotizacion } from './cotizacionEstado'

const CLAVE_SUC = 'stockNieto.sucursal'
const leerSuc = () => { try { return localStorage.getItem(CLAVE_SUC) || '' } catch { return '' } }
const guardarSuc = (v) => { try { localStorage.setItem(CLAVE_SUC, v) } catch { /* sin almacenamiento */ } }
const POR_PAGINA = 50

export default function App() {
  const [catalogos, setCatalogos] = useState(null)
  const [errorCat, setErrorCat] = useState('')
  const [estado, setEstado] = useState({
    sucursal: leerSuc(), categ: 1, cred: 0, q: '', clase: '', marcas: [],
    conExistencia: true, renovado: false, vista: 'inventario', orden: 'cat', cod: '',
  })
  const [texto, setTexto] = useState('')
  const [resultado, setResultado] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [pagina, setPagina] = useState(1)
  const [visor, setVisor] = useState(null)            // { tipo:'pdf'|'img', ... }
  const fijoRef = useRef(null)
  const [pegado, setPegado] = useState(false)
  const [error, setError] = useState('')
  const [sincronizado, setSincronizado] = useState('')
  const [consulta, setConsulta] = useState(0)          // fuerza resincronizar
  const [sel, setSel] = useState(null)
  const [detalle, setDetalle] = useState(null)
  const [cargandoDetalle, setCargandoDetalle] = useState(false)
  const [mostrarSinExist, setMostrarSinExist] = useState(false)
  const [vc, setVc] = useState(undefined)              // undefined cerrado · null medida no existente · artículo
  const [cliente, setCliente] = useState(null)
  const [aviso, setAviso] = useState('')
  const { yo, pedirLogin, pedirSucursal, pedirCambioPassword, elegirSucursal, salir } = useSesion()
  const cotiz = useCotizacion(yo?.usuario.id, yo?.sucursalId)
  const [perfil, setPerfil] = useState(false)
  const enPantallaCot = estado.vista === 'cotizador' || estado.vista === 'cotizaciones' || estado.vista === 'usuarios'

  const cargarCatalogos = useCallback(() => {
    setErrorCat('')
    api.catalogos().then(c => {
      setCatalogos(c)
      setSincronizado(c.sincronizado)
      setEstado(e => (c.sucursales.some(s => s.clave === e.sucursal) ? e : { ...e, sucursal: c.sucursales[0]?.clave || '' }))
    }).catch(e => setErrorCat(e.message))
  }, [])
  useEffect(cargarCatalogos, [cargarCatalogos])

  const cambiar = useCallback((c) => {
    if (c.sucursal) guardarSuc(c.sucursal)
    setEstado(e => ({ ...e, ...c }))
  }, [])

  const params = useMemo(() => ({
    q: estado.q, clase: estado.clase, marca: estado.marcas.join(','), conExistencia: estado.conExistencia,
    renovado: estado.renovado, categ: estado.categ, cred: estado.cred, orden: estado.orden, suc: estado.sucursal, cod: estado.cod,
  }), [estado])

  // Cualquier cambio de búsqueda, filtro o vista regresa a la página 1.
  useEffect(() => { setPagina(1) }, [params, consulta])

  // Altura de la zona fija: el panel de detalle se pega justo debajo.
  // La cabecera es `position: fixed` y debajo hay un espacio reservado con su
  // altura NORMAL. Al compactarse solo cambia la cabecera flotante; la página no
  // se mueve, así que el navegador no corrige el scroll y no hay parpadeo.
  const [altoCabecera, setAltoCabecera] = useState(0)
  const pegadoRef = useRef(false)
  pegadoRef.current = pegado   // se actualiza en el render: el ResizeObserver lo lee ya al día
  // Además del ResizeObserver, se mide después de cada render (antes de pintar):
  // así el espacio reservado nunca se queda con la altura de otra vista.
  useLayoutEffect(() => {
    const el = fijoRef.current
    if (!el) return
    document.documentElement.style.setProperty('--fijo', el.offsetHeight + 'px')
    if (!pegado) setAltoCabecera(el.offsetHeight)
  })
  useEffect(() => {
    const el = fijoRef.current
    if (!el) return
    const medir = () => {
      document.documentElement.style.setProperty('--fijo', el.offsetHeight + 'px')
      if (!pegadoRef.current) setAltoCabecera(el.offsetHeight)   // reserva = tamaño normal
    }
    const ro = new ResizeObserver(medir); ro.observe(el); medir()
    const scroll = () => { const y = window.scrollY; setPegado(p => (p ? y > 40 : y > 90)) }
    window.addEventListener('scroll', scroll, { passive: true }); scroll()
    return () => { ro.disconnect(); window.removeEventListener('scroll', scroll) }
  }, [catalogos, enPantallaCot])

  // Mostrador necesita una búsqueda; Inventario puede listar todo.
  const debeConsultar = !!catalogos && !enPantallaCot && (estado.vista === 'inventario' || !!estado.q || !!estado.clase || estado.marcas.length > 0)

  useEffect(() => {
    if (!debeConsultar) { setResultado(null); return }
    const ctl = new AbortController()
    setCargando(true); setError('')
    api.buscar({ ...params, limit: POR_PAGINA, offset: (pagina - 1) * POR_PAGINA }, ctl.signal)
      .then(r => {
        setResultado(r); setSincronizado(r.sincronizado)
        setSel(s => (r.articulos.some(a => a.clave === s) ? s
          : (r.articulos.find(a => (a.existencias[params.suc] || 0) > 0) || r.articulos.find(a => a.totalRed > 0) || r.articulos[0])?.clave || null))
      })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => { if (!ctl.signal.aborted) setCargando(false) })
    return () => ctl.abort()
  }, [params, debeConsultar, consulta, estado.vista, pagina])

  // Detalle del artículo elegido (vista Mostrador).
  useEffect(() => {
    if (!sel || estado.vista !== 'mostrador') { setDetalle(null); return }
    const ctl = new AbortController()
    setCargandoDetalle(true)
    const enLista = resultado?.articulos.find(a => a.clave === sel)
    if (enLista) setDetalle(d => (d?.clave === sel ? d : enLista))
    api.detalle(sel, { categ: estado.categ, cred: estado.cred, conExistencia: estado.conExistencia }, ctl.signal)
      .then(setDetalle)
      .catch(e => { if (e.name !== 'AbortError') setDetalle(enLista || null) })
      .finally(() => { if (!ctl.signal.aborted) setCargandoDetalle(false) })
    return () => ctl.abort()
  }, [sel, estado.vista, estado.categ, estado.cred, estado.conExistencia, consulta]) // eslint-disable-line react-hooks/exhaustive-deps

  const irAPagina = (p) => {
    setPagina(p)
    // Sube al inicio de la lista, justo debajo de la zona fija.
    const top = Math.max((document.querySelector('main')?.offsetTop || 0) - (fijoRef.current?.offsetHeight || 0), 91)
    window.scrollTo({ top: Math.max(top, 0), behavior: 'smooth' })
  }
  const paginador = resultado && <Paginador pagina={pagina} total={resultado.total} porPagina={POR_PAGINA} onPagina={irAPagina} cargando={cargando} />

  const buscar = (q) => { setMostrarSinExist(false); setSel(null); cambiar({ q }); setConsulta(n => n + 1) }
  // Al cambiar de vista se conserva la búsqueda y se vuelve a consultar.
  // Orden inicial de cada vista: Mostrador por existencia, Inventario como el catálogo.
  // Mostrador y Cotización requieren sesión con sucursal; Inventario nunca pide login.
  const VISTAS_CON_SESION = ['mostrador', 'cotizador', 'cotizaciones', 'usuarios']
  // `sesion` permite continuar justo después del login, antes de que App re-renderice con el nuevo `yo`.
  const cambiarVista = (vista, sesion = yo) => {
    // Usuarios es solo del administrador (no depende de la sucursal elegida).
    if (vista === 'usuarios') {
      if (!sesion) { pedirLogin((s) => cambiarVista(vista, s)); return }
      if (sesion.usuario.rol !== 'admin') return
    } else if (VISTAS_CON_SESION.includes(vista) && !sesion?.sucursalId && sesion?.usuario.rol !== 'admin') {
      // Con sesión pero sin ninguna sucursal asignada, volver a pedir el login no sirve de nada.
      if (sesion && sesion.sucursales.length === 0) { avisar('Tu usuario no tiene sucursales asignadas; pídeselo al administrador.'); return }
      pedirLogin((s) => cambiarVista(vista, s)); return
    } else if (vista === 'cotizador' && sesion && !sesion.sucursalId) {
      // El admin ve todo sin sucursal; solo para cotizar elige una (clientes y condiciones salen del ERP de esa sucursal).
      pedirSucursal((s) => cambiarVista(vista, s)); return
    }
    cambiar({ vista, orden: vista === 'mostrador' ? 'disp' : 'cat' }); setConsulta(n => n + 1)
    api.catalogos().then(c => { setCatalogos(c); setSincronizado(c.sincronizado) }).catch(() => {})
  }
  // Si se pierde la sesión estando en una vista protegida, vuelve a Inventario.
  useEffect(() => { if ((!yo || (estado.vista === 'usuarios' && yo.usuario.rol !== 'admin')) && VISTAS_CON_SESION.includes(estado.vista)) cambiar({ vista: 'inventario', orden: 'cat' }) }, [yo]) // eslint-disable-line react-hooks/exhaustive-deps
  // La sucursal de Mostrador ("Disponible aquí") arranca con la de la sesión.
  useEffect(() => { const s = yo?.sucursales.find(x => x.sucursalId === yo.sucursalId); if (s?.clave) cambiar({ sucursal: s.clave }) }, [yo?.sucursalId]) // eslint-disable-line react-hooks/exhaustive-deps
  const avisar = (t) => { setAviso(t); setTimeout(() => setAviso(''), 2600) }
  const agregarCot = (a) => { cotiz.agregar(a); avisar(`${a.clave} agregada a la cotización`) }
  const abrirCotizacion = async (id) => {
    try {
      const c = await api.cotizacion(id)
      // El admin sin sucursal elegida toma la de la cotización (sus clientes y condiciones son de ese ERP).
      if (yo?.usuario.rol === 'admin' && !yo.sucursalId && c.sucursalId) await elegirSucursal(c.sucursalId)
      cotiz.cargar(c); cambiar({ vista: 'cotizador' })
    } catch (e) { avisar(e.message) }
  }
  const irCotizador = () => (yo?.sucursalId ? cambiar({ vista: 'cotizador' }) : pedirSucursal(() => cambiar({ vista: 'cotizador' })))
  const verPdf = (titulo, url, archivo) => setVisor({ tipo: 'pdf', titulo, url, archivo })

  if (errorCat) {
    return <div className="empty"><h2>No se pudo conectar con existencias</h2>{errorCat}<br /><button className="btn" onClick={cargarCatalogos}><RefreshCw />Reintentar</button></div>
  }
  if (!catalogos) return <div className="empty">Cargando…</div>

  const sucActual = catalogos.sucursales.find(s => s.clave === estado.sucursal)
  // Se cotiza solo viendo la sucursal de la sesión: la cotización usa sus precios, no los de la sucursal consultada.
  const sucSesion = yo?.sucursales.find(x => x.sucursalId === yo.sucursalId)
  const otraSuc = sucSesion?.clave && sucSesion.clave !== estado.sucursal ? sucSesion : null
  const encabezado = (
    <Encabezado sincronizado={sincronizado} errorSync={!!error} vista={estado.vista} onVista={cambiarVista}
      piezasCot={cotiz.piezas} onCotizacion={() => cambiarVista('cotizador')}
      yo={yo} onSalir={salir} onSucursal={pedirSucursal} onPassword={pedirCambioPassword}
      onPerfil={() => setPerfil(true)} onUsuarios={() => cambiarVista('usuarios')} />
  )
  return (
    <>
      {enPantallaCot ? (<>
        {encabezado}
        <main>
          {estado.vista === 'usuarios'
            ? <Usuarios catalogos={catalogos} onVolver={() => cambiarVista('inventario')} />
            : estado.vista === 'cotizador'
            ? <Cotizador cotiz={cotiz} catalogos={catalogos} preciosPara={{ categ: estado.categ, cred: estado.cred }}
              onVolver={() => cambiarVista('mostrador')} onMisCotizaciones={() => cambiar({ vista: 'cotizaciones' })} onVerPdf={verPdf} onAvisar={avisar} />
            : <MisCotizaciones onAbrir={abrirCotizacion} onVolver={irCotizador} onVerPdf={verPdf} />}
        </main>
      </>) : (<>
      {/* Encabezado, búsqueda y filtros quedan fijos al hacer scroll (y se compactan). */}
      <div className={'fijo' + (pegado ? ' pegado' : '')} ref={fijoRef}>
        {encabezado}
        <Franja catalogos={catalogos} estado={estado} cambiar={cambiar} texto={texto} setTexto={setTexto} onBuscar={buscar} />
        <Filtros catalogos={catalogos} estado={estado} cambiar={cambiar} paramsExport={params} />
        {estado.vista === 'inventario' && resultado && debeConsultar && <InventarioResumen resultado={resultado} estado={estado} cambiar={cambiar} catalogos={catalogos} />}
      </div>
      <div className="fijo-espacio" style={{ height: altoCabecera }} aria-hidden="true" />
      <main>
        {error && <div className="banner"><span>{error}</span><button className="btn" onClick={() => setConsulta(n => n + 1)}><RefreshCw />Reintentar</button></div>}
        {!debeConsultar
          ? <div className="empty"><h2>¿Qué llanta busca el cliente?</h2>Escribe una medida, clave, modelo o MSPN, o elige una clase para ver qué hay, dónde y a qué precio.</div>
          : !resultado
            ? <div className="skel" style={{ height: 320 }} />
            : <div style={{ opacity: cargando ? 0.55 : 1, transition: 'opacity .15s' }}>
              {estado.vista === 'mostrador'
                ? <Mostrador resultado={resultado} estado={estado} cambiar={cambiar} catalogos={catalogos}
                  sel={sel} setSel={setSel} detalle={detalle} cargandoDetalle={cargandoDetalle}
                  mostrarSinExist={mostrarSinExist} setMostrarSinExist={setMostrarSinExist}
                  paginador={paginador} onVentaCaida={setVc} onMostrarCliente={setCliente}
                  onVerPdf={verPdf} onAgregarCot={otraSuc ? null : agregarCot} sucCotiza={otraSuc} enCot={cotiz.enCotizacion}
                  onVerImagenes={(titulo, imagenes) => setVisor({ tipo: 'img', titulo, imagenes })} />
                : <Inventario resultado={resultado} estado={estado} catalogos={catalogos}
                  paginador={paginador} onVentaCaida={setVc} onVerPdf={verPdf}
                  onBuscar={(clave) => { setTexto(clave); buscar(clave) }} />}
            </div>}
      </main>
      </>)}
      {cliente && <MostrarCliente a={cliente} sucursal={estado.sucursal} nombreSucursal={sucActual?.nombre || ''} onCerrar={() => setCliente(null)} />}
      {vc !== undefined && <VentaCaida articulo={vc} sucursalId={sucActual?.id} onCerrar={() => setVc(undefined)}
        onGuardada={() => { setVc(undefined); avisar('Venta caída guardada') }} />}
      {visor?.tipo === 'pdf' && <VisorPdf titulo={visor.titulo} url={visor.url} archivo={visor.archivo} onCerrar={() => setVisor(null)} />}
      {visor?.tipo === 'img' && <VisorImagenes titulo={visor.titulo} imagenes={visor.imagenes} onCerrar={() => setVisor(null)} />}
      <Login />
      {perfil && yo && <MiPerfil onCerrar={() => setPerfil(false)} />}
      {aviso && <div className="toast" role="status">{aviso}</div>}
    </>
  )
}

import { useEffect, useState } from 'react'
import { ArrowLeft, Copy, KeyRound, Plus, Printer, Save, Search, UserCheck, UserX } from 'lucide-react'
import { api, mensaje409 } from '../api'

const ROLES = [['asesor', 'Asesor'], ['gerente', 'Gerente'], ['admin', 'Administrador']]
const EVENTO = { login_ok: 'Entró', login_fallido: 'Intento fallido', bloqueo: 'Bloqueado', cambio_password: 'Cambió contraseña',
  logout: 'Cerró sesión', sesion_reemplazada: 'Sesión cerrada por otro dispositivo', reset_admin: 'Contraseña restablecida' }

function Editor({ u, catalogos, onGuardado, onCancelar, onTemporal }) {
  const [f, setF] = useState(u || { clave: '', nombre: '', apellidos: '', correo: '', rol: 'asesor', activo: true, sucursales: [] })
  const [errores, setErrores] = useState({})
  const [temporal, setTemporal] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const tieneSuc = (id) => f.sucursales.find(s => s.sucursalId === id)
  const alternarSuc = (id) => setF({ ...f, sucursales: tieneSuc(id) ? f.sucursales.filter(s => s.sucursalId !== id) : [...f.sucursales, { sucursalId: id, clavePiso: null }] })
  const piso = (id, v) => setF({ ...f, sucursales: f.sucursales.map(s => (s.sucursalId === id ? { ...s, clavePiso: v } : s)) })
  const guardar = async () => {
    setErrores({})
    try {
      const r = u ? await api.editarUsuario(u.id, f) : await api.crearUsuario(f)
      if (r.estado === 409) return setErrores({ general: mensaje409(r) })   // p. ej. "Ese usuario ya existe": el editor sigue abierto
      onGuardado(r.usuario)
    } catch (e) { setErrores(e.datos?.errores || { general: e.message }) }
  }
  const darTemporal = async () => {
    setErrores({})
    try { const r = await api.temporal(u.id); setTemporal(r.temporal); onTemporal() } catch (e) { setErrores({ general: e.message }) }
  }
  const alternarActivo = async () => {
    setErrores({})
    try {
      const r = await api.editarUsuario(u.id, { activo: !u.activo })
      if (r.estado === 409) return setErrores({ general: mensaje409(r) })
      onGuardado(r.usuario)
    } catch (e) { setErrores({ general: e.message }) }
  }
  return (
    <section className="cz-card">
      <h3>{u ? `Editar ${u.clave}` : 'Nuevo usuario'}</h3>
      <div className="mb" style={{ padding: 0 }}>
        <label className="fl">Usuario<input value={f.clave} onChange={set('clave')} disabled={!!u} maxLength={30} />{errores.clave && <span className="err">{errores.clave}</span>}</label>
        <label className="fl">Rol<select value={f.rol} onChange={set('rol')}>{ROLES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="fl">Nombre<input value={f.nombre} onChange={set('nombre')} maxLength={60} />{errores.nombre && <span className="err">{errores.nombre}</span>}</label>
        <label className="fl">Apellidos<input value={f.apellidos} onChange={set('apellidos')} maxLength={60} /></label>
        <label className="fl full">Correo<input value={f.correo} onChange={set('correo')} maxLength={120} /></label>
        <div className="fl full">Sucursales y clave de asesor de piso (ERP)
          <div className="usr-sucs">
            {catalogos.sucursales.map(s => (
              <label key={s.id} className={'usr-suc' + (tieneSuc(s.id) ? ' on' : '')}>
                <input type="checkbox" checked={!!tieneSuc(s.id)} onChange={() => alternarSuc(s.id)} />{s.nombre}
                {tieneSuc(s.id) && <input className="usr-piso" inputMode="numeric" placeholder="Clave piso" value={tieneSuc(s.id).clavePiso ?? ''} onChange={(e) => piso(s.id, e.target.value.replace(/\D/g, ''))} />}
              </label>))}
          </div>
        </div>
        {errores.general && <div className="err full">{errores.general}</div>}
      </div>
      {temporal && <div className="warnbox" style={{ marginTop: 10 }}>Contraseña temporal: <b className="temporal">{temporal}</b>. Entrégala al usuario; no se volverá a mostrar.</div>}
      <div className="mf" style={{ padding: '12px 0 0' }}>
        {u && !u.credencialSistemaWeb && <button className="btn" onClick={darTemporal}><KeyRound />Contraseña temporal</button>}
        {u && <button className="btn" onClick={alternarActivo}>{u.activo ? <><UserX />Desactivar</> : <><UserCheck />Activar</>}</button>}
        <button className="btn" onClick={onCancelar}>Cerrar</button>
        <button className="btn blue" onClick={guardar}><Save />Guardar</button>
      </div>
    </section>
  )
}

// Contraseñas temporales de toda una sucursal de una vez. Se muestran una sola vez para repartirlas.
function TemporalesSucursal({ catalogos, nomSuc, onCerrar, onHecho }) {
  const [suc, setSuc] = useState('')
  const [incluir, setIncluir] = useState(false)
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const generar = async () => {
    if (incluir && !window.confirm('A quienes ya tienen contraseña se les cambiará por una temporal y se les cerrará la sesión. ¿Continuar?')) return
    setError(''); setEnviando(true)
    try { const r = await api.temporalSucursal(Number(suc), incluir); setLista(r.usuarios); onHecho() } catch (e) { setError(e.message) } finally { setEnviando(false) }
  }
  const filas = (lista || []).map(u => [u.clave.toLowerCase(), u.nombreCompleto, u.sucursales.map(nomSuc).join(', '), u.temporal])
  const copiar = () => navigator.clipboard?.writeText(['Usuario\tNombre\tSucursal\tContraseña temporal', ...filas.map(f => f.join('\t'))].join('\n'))
  const imprimir = () => {
    const w = window.open('', '_blank', 'width=800,height=600')
    if (!w) return
    const esc = (s) => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]))
    w.document.write(`<!doctype html><meta charset="utf-8"><title>Contraseñas temporales</title><style>body{font:14px system-ui,sans-serif;margin:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:6px 8px;text-align:left}td:last-child{font:600 15px monospace}</style>
      <h2>Stock Nieto: contraseñas temporales</h2><p>Entra en Stock Nieto con tu usuario y esta contraseña; el sistema te pedirá cambiarla.</p>
      <table><tr><th>Usuario</th><th>Nombre</th><th>Sucursal</th><th>Contraseña temporal</th></tr>${filas.map(f => `<tr>${f.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`)
    w.document.close(); w.focus(); w.print()
  }
  return (
    <section className="cz-card">
      <h3>Contraseñas temporales por sucursal</h3>
      {!lista ? (<>
        <div className="mb" style={{ padding: 0 }}>
          <label className="fl">Sucursal<select value={suc} onChange={(e) => setSuc(e.target.value)}>
            <option value="">Elige…</option><option value="0">Todas las sucursales</option>
            {catalogos.sucursales.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select></label>
          <label className="fl full"><span><input type="checkbox" checked={incluir} onChange={(e) => setIncluir(e.target.checked)} /> Incluir a quienes ya tienen contraseña (se les cierra la sesión)</span></label>
          <p className="d-meta full">Por omisión solo se generan para quienes aún no tienen contraseña. Los administradores no se incluyen.</p>
          {error && <div className="err full">{error}</div>}
        </div>
        <div className="mf" style={{ padding: '12px 0 0' }}>
          <button className="btn" onClick={onCerrar}>Cerrar</button>
          <button className="btn blue" disabled={suc === '' || enviando} onClick={generar}><KeyRound />{enviando ? 'Generando…' : 'Generar contraseñas'}</button>
        </div>
      </>) : (<>
        {lista.length === 0 ? <p>No hay usuarios pendientes de contraseña en esa sucursal.</p> : (<>
          <div className="warnbox">Estas contraseñas solo se muestran ahora. Cópialas o imprímelas antes de cerrar; cada usuario la cambia al entrar.</div>
          <table className="cz-tabla" style={{ marginTop: 10 }}>
            <thead><tr><th className="l">Usuario</th><th className="l">Nombre</th><th className="l">Sucursal</th><th className="l">Contraseña temporal</th></tr></thead>
            <tbody>{filas.map(f => <tr key={f[0]}><td className="l"><b>{f[0]}</b></td><td className="l">{f[1]}</td><td className="l d-meta">{f[2]}</td><td className="l"><b className="temporal">{f[3]}</b></td></tr>)}</tbody>
          </table>
        </>)}
        <div className="mf" style={{ padding: '12px 0 0' }}>
          {lista.length > 0 && <><button className="btn" onClick={copiar}><Copy />Copiar</button><button className="btn" onClick={imprimir}><Printer />Imprimir</button></>}
          <button className="btn blue" onClick={onCerrar}>Listo</button>
        </div>
      </>)}
    </section>
  )
}

export default function Usuarios({ catalogos, onVolver }) {
  const [q, setQ] = useState('')
  const [lista, setLista] = useState([])
  const [editando, setEditando] = useState(null)   // null | 'nuevo' | usuario
  const [eventos, setEventos] = useState([])
  const [lote, setLote] = useState(false)
  const cargar = () => api.usuarios({ q }).then(r => setLista(r.usuarios)).catch(() => {})
  useEffect(() => { const t = setTimeout(cargar, 250); return () => clearTimeout(t) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.bitacora({ limit: 50 }).then(r => setEventos(r.eventos)).catch(() => {}) }, [lista])
  const nomSuc = (id) => catalogos.sucursales.find(s => s.id === id)?.nombre || id
  return (
    <div className="cz">
      <div className="cz-barra">
        <button className="btn" onClick={onVolver}><ArrowLeft />Volver</button>
        <div className="cz-titulo"><h2>Usuarios</h2><span className="d-meta">Altas, roles, sucursales y contraseñas temporales</span></div>
        <div className="cz-barra-der">
          {/* Con Sistema Web, asesores y gerentes no usan contraseña de aquí. */}
          {!lista.some(u => u.credencialSistemaWeb) && <button className="btn" onClick={() => { setEditando(null); setLote(true) }}><KeyRound />Temporales por sucursal</button>}
          <button className="btn blue" onClick={() => { setLote(false); setEditando('nuevo') }}><Plus />Nuevo usuario</button>
        </div>
      </div>
      {lote && <TemporalesSucursal catalogos={catalogos} nomSuc={nomSuc} onCerrar={() => setLote(false)} onHecho={cargar} />}
      {editando && <Editor key={editando === 'nuevo' ? 'nuevo' : `${editando.id}-${editando.activo}`} u={editando === 'nuevo' ? null : editando} catalogos={catalogos} onCancelar={() => setEditando(null)} onTemporal={cargar} onGuardado={(u) => { setEditando(u); cargar() }} />}
      <section className="cz-card">
        <div className="qbox chica"><Search className="ic-18" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por usuario o nombre" /></div>
        <table className="cz-tabla mis" style={{ marginTop: 10 }}>
          <thead><tr><th className="l">Usuario</th><th className="l">Nombre</th><th className="l">Rol</th><th className="l">Sucursales</th><th>Estado</th></tr></thead>
          <tbody>{lista.map(u => (
            <tr key={u.id} className="clic" onClick={() => setEditando(u)}>
              <td className="l"><b>{u.clave}</b></td><td className="l">{u.nombreCompleto}</td><td className="l">{ROLES.find(r => r[0] === u.rol)?.[1]}</td>
              <td className="l d-meta">{u.sucursales.map(s => `${nomSuc(s.sucursalId)}${s.clavePiso ? ` (${s.clavePiso})` : ''}`).join(', ') || '—'}</td>
              <td>{!u.activo ? <span className="stpill st-f">Inactivo</span> : !u.tieneContrasena ? <span className="stpill st-o">Sin contraseña</span> : u.debeCambiar ? <span className="stpill st-o">Temporal</span> : <span className="stpill st-g">Activo</span>}</td>
            </tr>))}</tbody>
        </table>
      </section>
      <section className="cz-card">
        <h3>Bitácora de accesos</h3>
        <table className="cz-tabla"><tbody>{eventos.map(e => (
          <tr key={e.id}><td className="l d-meta">{e.fecha}</td><td className="l">{[e.nombre, e.apellidos].filter(Boolean).join(' ') || e.clave}</td><td className="l">{EVENTO[e.evento] || e.evento}</td><td className="l d-meta">{e.ip}</td></tr>))}</tbody></table>
      </section>
    </div>
  )
}

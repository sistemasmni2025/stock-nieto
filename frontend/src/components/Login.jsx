import { useEffect, useRef, useState } from 'react'
import { KeyRound, LogIn, Store, X } from 'lucide-react'
import { useSesion } from '../sesion'

const AVISO = {
  otra_sesion: 'Tu sesión se abrió en otro dispositivo.',
  expirada: 'Tu sesión se cerró por inactividad.',
  reset_admin: 'El administrador restableció tu contraseña.',
  desactivado: 'Tu usuario está desactivado.',
}

export default function Login() {
  const { yo, pedido, entrar, cambiarPassword, elegirSucursal, cerrarLogin } = useSesion()
  const ref = useRef(null)
  const [clave, setClave] = useState('')
  const [pass, setPass] = useState('')
  const [nueva, setNueva] = useState('')
  const [nueva2, setNueva2] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => {
    if (pedido && !ref.current?.open) ref.current?.showModal()
    if (!pedido) {
      ref.current?.close()
      // Equipo compartido: nada de lo escrito sobrevive al cierre del modal.
      setClave(''); setPass(''); setNueva(''); setNueva2(''); setError('')
    }
  }, [pedido])
  if (!pedido) return null
  const paso = pedido.paso || 'login'
  // "Cambiar sucursal" desde el menú (ya hay sucursal y nada que continuar) se puede cancelar; la elección obligatoria al entrar no.
  // El admin no está obligado a elegir: siempre puede cancelar.
  // "Cambiar contraseña" desde el menú también se puede cancelar; el cambio obligatorio (contraseña temporal) no.
  const puedeCancelar = paso === 'login' || (paso === 'cambiar' && !!pedido.voluntario)
    || (paso === 'sucursal' && (yo?.usuario.rol === 'admin' || (!pedido.alEntrar && !!yo?.sucursalId)))
  const correr = async (fn) => { setError(''); setEnviando(true); try { await fn() } catch (e) { setError(e.message) } finally { setEnviando(false) } }

  return (
    <dialog ref={ref} className="modal login" onCancel={(e) => { e.preventDefault(); if (puedeCancelar) cerrarLogin() }}>
      {paso === 'login' && (
        <form onSubmit={(e) => { e.preventDefault(); correr(async () => { const r = await entrar(clave.trim(), pass); if (!r.usuario.debeCambiar) setPass('') }) }}>
          <div className="mh"><h2>Iniciar sesión</h2><p>Entra con tu usuario y contraseña de Sistema Web.</p></div>
          <div className="mb">
            {AVISO[pedido.motivo] && <div className="warnbox">{AVISO[pedido.motivo]}</div>}
            <label className="fl full">Usuario<input value={clave} onChange={(e) => setClave(e.target.value.toUpperCase())} autoFocus autoComplete="username" /></label>
            <label className="fl full">Contraseña<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" /></label>
            {error && <div className="err full">{error}</div>}
          </div>
          <div className="mf">
            <button type="button" className="btn" onClick={cerrarLogin}><X />Cancelar</button>
            <button className="btn blue" disabled={enviando || !clave || !pass}><LogIn />{enviando ? 'Entrando…' : 'Entrar'}</button>
          </div>
        </form>
      )}
      {paso === 'cambiar' && (
        <form onSubmit={(e) => { e.preventDefault(); if (nueva !== nueva2) return setError('Las contraseñas no coinciden'); correr(async () => { await cambiarPassword(pass, nueva); setPass(''); setNueva(''); setNueva2('') }) }}>
          <div className="mh">
            <h2>{pedido.voluntario ? 'Cambiar contraseña' : 'Crea tu contraseña'}</h2>
            <p>{pedido.voluntario ? 'Escribe tu contraseña actual y la nueva (mínimo 8 caracteres).' : 'Tu contraseña es temporal. Escribe una nueva que solo tú conozcas (mínimo 8 caracteres).'}</p>
          </div>
          <div className="mb">
            {/* Si vino del paso de login, la temporal ya está escrita; desde el menú o tras recargar hay que pedirla. */}
            {pedido.pedirActual && <label className="fl full">Contraseña actual<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus autoComplete="current-password" /></label>}
            <label className="fl full">Nueva contraseña<input type="password" value={nueva} onChange={(e) => setNueva(e.target.value)} autoFocus={!pedido.pedirActual} autoComplete="new-password" /></label>
            <label className="fl full">Repite la nueva contraseña<input type="password" value={nueva2} onChange={(e) => setNueva2(e.target.value)} autoComplete="new-password" /></label>
            {error && <div className="err full">{error}</div>}
          </div>
          <div className="mf">
            {pedido.voluntario && <button type="button" className="btn" onClick={cerrarLogin}><X />Cancelar</button>}
            <button className="btn blue" disabled={enviando || nueva.length < 8 || (pedido.pedirActual && !pass)}><KeyRound />Guardar contraseña</button>
          </div>
        </form>
      )}
      {paso === 'sucursal' && yo && (
        <div>
          <div className="mh"><h2>¿En qué sucursal trabajas hoy?</h2><p>Las cotizaciones y las condiciones del ERP serán de esta sucursal.</p></div>
          <div className="mb login-sucs">
            {yo.sucursales.map(s => <button key={s.sucursalId} className="btn" onClick={() => correr(() => elegirSucursal(s.sucursalId))}><Store />{s.nombre}</button>)}
            {/* El admin puede volver a ver todo sin sucursal (no aplica cuando la pide el Cotizador). */}
            {yo.usuario.rol === 'admin' && yo.sucursalId > 0 && !pedido.alEntrar
              && <button className="btn" onClick={() => correr(() => elegirSucursal(0))}><Store />Todas las sucursales</button>}
            {error && <div className="err full">{error}</div>}
          </div>
          {puedeCancelar && <div className="mf"><button type="button" className="btn" onClick={cerrarLogin}><X />Cancelar</button></div>}
        </div>
      )}
    </dialog>
  )
}

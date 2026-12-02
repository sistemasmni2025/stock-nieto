import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'

const Ctx = createContext(null)
export const useSesion = () => useContext(Ctx)
// Al entrar, el asesor o gerente con varias sucursales elige una; el admin ve todas y elige solo para cotizar.
const debeElegir = (r) => r.usuario.rol !== 'admin' && !r.sucursalId && r.sucursales.length > 1

export function SesionProvider({ children }) {
  const [yo, setYo] = useState(null)
  const [cargando, setCargando] = useState(true)
  // { motivo, error, alEntrar, paso } cuando hay que mostrar el login. alEntrar(yo) recibe la sesión recién abierta.
  const [pedido, setPedido] = useState(null)

  // Al abrir la página: sin sesión (401) es lo normal; api.js no avisa de sesión perdida en ese caso.
  // Si la contraseña sigue siendo temporal (p. ej. recargó la página a medias), se vuelve a pedir el cambio.
  useEffect(() => {
    api.yo().then(r => { setYo(r); if (r.usuario.debeCambiar) setPedido({ paso: 'cambiar', pedirActual: true }) })
      .catch(() => setYo(null)).finally(() => setCargando(false))
  }, [])
  useEffect(() => {
    const perdida = (e) => { setYo(null); setPedido({ motivo: e.detail.motivo, error: e.detail.error }) }
    window.addEventListener('sn:sesion-perdida', perdida)
    return () => window.removeEventListener('sn:sesion-perdida', perdida)
  }, [])

  const entrar = useCallback(async (clave, password) => {
    const r = await api.login(clave, password)
    setYo(r)
    const alEntrar = pedido?.alEntrar
    setPedido(r.usuario.debeCambiar || debeElegir(r) ? { paso: r.usuario.debeCambiar ? 'cambiar' : 'sucursal', alEntrar } : null)
    if (!r.usuario.debeCambiar && !debeElegir(r) && alEntrar) alEntrar(r)
    return r
  }, [pedido])
  const salir = useCallback(async () => {
    await api.logout().catch(() => {}); setYo(null); setPedido(null)
    window.dispatchEvent(new CustomEvent('sn:sesion-cerrada'))   // la cotización en curso no pasa al siguiente usuario
  }, [])
  const cambiarPassword = useCallback(async (actual, nueva) => {
    await api.cambiarPassword(actual, nueva)
    const r = await api.yo(); setYo(r)
    const alEntrar = pedido?.alEntrar
    if (debeElegir(r)) setPedido({ paso: 'sucursal', alEntrar })
    else { setPedido(null); alEntrar?.(r) }
  }, [pedido])
  const elegirSucursal = useCallback(async (id) => {
    const r = await api.elegirSucursal(id); setYo(r)
    const alEntrar = pedido?.alEntrar
    setPedido(null); alEntrar?.(r)
  }, [pedido])
  const pedirLogin = useCallback((alEntrar) => setPedido({ alEntrar }), [])
  // alEntrar (opcional) continúa la acción que necesitaba sucursal, p. ej. el admin que abre el Cotizador.
  const pedirSucursal = useCallback((alEntrar) => setPedido({ paso: 'sucursal', alEntrar }), [])
  // Desde el menú: pide la contraseña actual y se puede cancelar.
  const pedirCambioPassword = useCallback(() => setPedido({ paso: 'cambiar', pedirActual: true, voluntario: true }), [])
  const cerrarLogin = useCallback(() => setPedido(null), [])

  return (
    <Ctx.Provider value={{ yo, cargando, pedido, motivo: pedido?.motivo, entrar, salir, cambiarPassword, elegirSucursal, pedirLogin, pedirSucursal, pedirCambioPassword, cerrarLogin, setYo }}>
      {children}
    </Ctx.Provider>
  )
}

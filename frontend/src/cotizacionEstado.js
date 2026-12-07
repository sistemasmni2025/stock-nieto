import { useCallback, useEffect, useState } from 'react'

// Cotización en curso: se guarda en el navegador para no perderla al cambiar
// de búsqueda o recargar. Solo se guardan claves y cantidades (y, en los servicios,
// descripción y precio capturados); los demás precios los calcula siempre el servidor.
const CLAVE = 'stockNieto.cotizacion'

// Al quitar el cliente se restablecen también las condiciones y el vehículo (dependen de él).
export const SIN_CLIENTE = { cliente: null, fuente: 'mostrador', categoria: 1, diasCredito: 0, erpCategoria: 1, erpDiasCredito: 0, especial: false, motivoCondiciones: '', vehiculo: null, sinVehiculo: false }

// usuarioId y sucursalId: de quién y de qué sucursal es el borrador (el equipo puede ser compartido).
const vacia = () => ({ usuarioId: null, sucursalId: null, id: null, folio: null, estado: null, motivoCancelacion: '', partidas: [], cliente: null, categoria: 1, diasCredito: 0, fuente: 'mostrador', notas: '',
  erpCategoria: 1, erpDiasCredito: 0, especial: false, motivoCondiciones: '', auditoria: null,
  vehiculo: null, sinVehiculo: false, km: '', observaciones: '', asesor: null })
const idLocal = () => Math.random().toString(36).slice(2, 10)
// Las partidas guardadas antes de la fase 2 no traen id ni tipo.
const leer = () => {
  try {
    const g = { ...vacia(), ...JSON.parse(localStorage.getItem(CLAVE) || '{}') }
    return { ...g, partidas: (g.partidas || []).map(p => ({ id: p.id || idLocal(), tipo: p.tipo || 'llanta', ...p })) }
  } catch { return vacia() }
}

export function useCotizacion(usuarioId, sucursalId) {
  const [cot, setCot] = useState(leer)
  useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(cot)) } catch { /* sin almacenamiento */ } }, [cot])

  // El borrador es de quien lo empezó: si entra otro usuario arranca vacío; si vuelve el mismo (p. ej. tras expirar la sesión) se conserva.
  useEffect(() => {
    if (!usuarioId) return
    setCot(c => (c.usuarioId === usuarioId ? c : { ...vacia(), usuarioId }))
  }, [usuarioId])
  // Cerrar sesión a propósito descarta el borrador (el cierre por expiración no pasa por aquí).
  useEffect(() => {
    const cerrada = () => setCot(vacia())
    window.addEventListener('sn:sesion-cerrada', cerrada)
    return () => window.removeEventListener('sn:sesion-cerrada', cerrada)
  }, [])
  // Las condiciones del ERP son de la sucursal: al cambiar de sucursal una cotización nueva con cliente del ERP lo pierde.
  useEffect(() => {
    if (!sucursalId) return
    setCot(c => {
      if (c.sucursalId === sucursalId) return c
      const limpia = c.sucursalId && !c.id && c.cliente && !c.cliente.mostrador
      return { ...c, ...(limpia ? SIN_CLIENTE : {}), sucursalId }
    })
  }, [sucursalId])

  const agregar = useCallback((a, cantidad = 1, tipo) => setCot(c => {
    const t = tipo || (a.grupo?.clase === 'L' ? 'accesorio' : 'llanta')
    const i = c.partidas.findIndex(p => p.tipo !== 'servicio' && p.clave === a.clave)
    const partidas = [...c.partidas]
    if (i >= 0) partidas[i] = { ...partidas[i], cantidad: partidas[i].cantidad + cantidad }
    else partidas.push({ id: idLocal(), tipo: t, clave: a.clave, cantidad, descripcion: a.descripcion, imagen: a.imagen })
    return { ...c, partidas }
  }), [])
  const agregarServicio = useCallback((s) => setCot(c => ({ ...c, partidas: [...c.partidas, { id: idLocal(), tipo: 'servicio', clave: s.clave || '', descripcion: s.descripcion, cantidad: s.cantidad, precio: s.precio }] })), [])
  const cambiarPartida = useCallback((id, cambios) => setCot(c => ({ ...c, partidas: c.partidas.map(p => (p.id === id ? { ...p, ...cambios } : p)) })), [])
  const cambiarCantidad = useCallback((id, cantidad) => cambiarPartida(id, { cantidad: Math.max(1, Math.min(9999, cantidad || 1)) }), [cambiarPartida])
  const quitar = useCallback((id) => setCot(c => ({ ...c, partidas: c.partidas.filter(p => p.id !== id) })), [])
  const cambiar = useCallback((cambios) => setCot(c => ({ ...c, ...cambios })), [])
  const nueva = useCallback(() => setCot(c => ({ ...vacia(), usuarioId: c.usuarioId, sucursalId: c.sucursalId })), [])
  const cargar = useCallback((guardada) => setCot(c => ({
    usuarioId: c.usuarioId, sucursalId: c.sucursalId,
    id: guardada.id, folio: guardada.folio, estado: guardada.estado, motivoCancelacion: guardada.motivoCancelacion || '', notas: guardada.notas || '',
    partidas: guardada.lineas.map(l => ({ id: idLocal(), tipo: l.tipo, clave: l.clave, cantidad: l.cantidad, descripcion: l.descripcion,
      precio: l.tipo === 'servicio' ? l.precio?.pventa : undefined })),
    vehiculo: guardada.vehiculo || null, sinVehiculo: !guardada.vehiculo, km: guardada.km ? String(guardada.km) : '', observaciones: guardada.observaciones || '', asesor: guardada.asesor || null,
    cliente: guardada.cliente.clave || guardada.cliente.nombre ? { ...guardada.cliente, mostrador: !guardada.cliente.clave } : null,
    categoria: guardada.categoria, diasCredito: guardada.diasCredito, fuente: guardada.fuente,
    erpCategoria: guardada.auditoria?.erpCategoria ?? guardada.categoria, erpDiasCredito: guardada.auditoria?.erpDiasCredito ?? guardada.diasCredito,
    especial: !!guardada.auditoria?.especiales, motivoCondiciones: guardada.auditoria?.motivo || '', auditoria: guardada.auditoria || null,
  })), [])
  const piezas = cot.partidas.reduce((s, p) => s + p.cantidad, 0)
  const enCotizacion = useCallback((clave) => cot.partidas.find(p => p.tipo !== 'servicio' && p.clave === clave)?.cantidad || 0, [cot.partidas])

  return { cot, agregar, agregarServicio, cambiarPartida, cambiarCantidad, quitar, cambiar, nueva, cargar, piezas, enCotizacion }
}

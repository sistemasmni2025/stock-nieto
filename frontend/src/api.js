// Cliente de la API de Stock Nieto.

const MODIFICA = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

async function pedir(url, opciones = {}) {
  const metodo = (opciones.method || 'GET').toUpperCase()
  const headers = { ...(opciones.headers || {}), ...(MODIFICA.has(metodo) ? { 'X-Stock-Nieto': '1' } : {}) }
  const r = await fetch(url, { ...opciones, headers, credentials: 'same-origin' })
  let datos = null
  try { datos = await r.json() } catch { /* respuesta sin cuerpo */ }
  // Sesión perdida: avisa a la ventana. La consulta de arranque (/api/auth/yo, con cualquier motivo de 401) y el login no cuentan.
  if (r.status === 401 && datos?.motivo && !url.startsWith('api/auth/login') && !url.startsWith('api/auth/yo')) {
    window.dispatchEvent(new CustomEvent('sn:sesion-perdida', { detail: { motivo: datos.motivo, error: datos.error } }))
  }
  if (!r.ok && r.status !== 409) {
    const e = new Error((datos && (datos.error || Object.values(datos.errores || {})[0])) || 'No se pudo consultar la información.')
    e.estado = r.status
    e.datos = datos
    throw e
  }
  return { estado: r.status, ...datos }
}
// Los 409 no lanzan (ventas caídas los usa para "hay existencia, ¿confirmas?"): quien no lo espera debe revisar `r.estado === 409` y mostrar esto.
export const mensaje409 = (r) => r.error || Object.values(r.errores || {})[0] || 'No se pudo completar la acción.'
const json = (method, cuerpo) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) })

const qs = (p) => new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()

export const api = {
  login: (clave, password) => pedir('api/auth/login', json('POST', { clave, password })),
  logout: () => pedir('api/auth/logout', json('POST')),
  yo: () => pedir('api/auth/yo'),
  cambiarPassword: (actual, nueva) => pedir('api/auth/password', json('POST', { actual, nueva })),
  elegirSucursal: (sucursalId) => pedir('api/auth/sucursal', json('POST', { sucursalId })),
  guardarPerfil: (perfil) => pedir('api/auth/perfil', json('PUT', perfil)),
  usuarios: (p) => pedir('api/usuarios?' + qs(p || {})),
  crearUsuario: (d) => pedir('api/usuarios', json('POST', d)),
  editarUsuario: (id, d) => pedir(`api/usuarios/${id}`, json('PUT', d)),
  temporal: (id) => pedir(`api/usuarios/${id}/password-temporal`, json('POST')),
  temporalSucursal: (sucursalId, incluirConContrasena) => pedir('api/usuarios/password-temporal-sucursal', json('POST', { sucursalId, incluirConContrasena })),
  bitacora: (p) => pedir('api/usuarios/bitacora?' + qs(p || {})),
  catalogos: () => pedir('api/catalogos'),
  buscar: (p, signal) => pedir('api/articulos?' + qs(p), { signal }),
  detalle: (cve, p, signal) => pedir(`api/articulos/${encodeURIComponent(cve)}?` + qs(p), { signal }),
  opcionesVC: () => pedir('api/ventas-caidas/opciones'),
  registrarVC: (cuerpo) => pedir('api/ventas-caidas', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
  }),
  urlExport: (p) => 'api/export.xlsx?' + qs(p),
  servicios: () => pedir('api/servicios'),
  clientesERP: (q, signal) => pedir('api/erp/clientes?' + qs({ q }), { signal }),
  vehiculosERP: (clave) => pedir(`api/erp/clientes/${encodeURIComponent(clave)}/vehiculos`),
  calcularCotizacion: (cuerpo, signal) => pedir('api/cotizaciones/calcular', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal,
  }),
  guardarCotizacion: (cuerpo) => pedir(cuerpo.id ? `api/cotizaciones/${cuerpo.id}` : 'api/cotizaciones', {
    method: cuerpo.id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
  }),
  cotizaciones: (p) => pedir('api/cotizaciones?' + qs(p)),
  cotizacion: (id) => pedir(`api/cotizaciones/${id}`),
  enviarCotizacion: (id, cuerpo) => pedir(`api/cotizaciones/${id}/correo`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo),
  }),
  autorizarCotizacion: (id) => pedir(`api/cotizaciones/${id}/autorizar`, json('POST')),
  urlPdfCotizacion: (id) => `api/cotizaciones/${id}/pdf`,
  descartarCotizacion: (id, motivo) => pedir(`api/cotizaciones/${id}/descartar`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motivo }),
  }),
  urlFicha: (cve) => `api/ficha/${encodeURIComponent(cve)}`,
  urlCampana: (url) => 'api/campana-pdf?' + qs({ url }),
}

export const dinero = (n) => '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const medidaTxt = (a) => {
  const d = a.descripcion || ''
  // La descripción ya trae la medida al inicio (p. ej. "245/75R17 ADVANTAGE…"); se separa para mostrarla grande.
  const m = d.match(/^(LT|P)?\s*[\d.]+(?:[X/][\d.]+)?\s*(?:Z?R|-|\/)\s*[\d.]+(?:\/C|LT)?/i)
  return m ? m[0].trim() : ''
}
export const nombreSinMedida = (a) => {
  const med = medidaTxt(a)
  return (med ? a.descripcion.slice(med.length) : a.descripcion).trim()
}

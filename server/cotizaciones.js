/**
 * Cotizaciones de Stock Nieto.
 *
 * - Los precios se calculan SIEMPRE aquí (motor del panel validado contra
 *   GeneXus) con la categoría y crédito de la cotización. Del navegador solo
 *   se aceptan claves y cantidades (y descripción/precio de los servicios libres).
 * - La sucursal y el asesor salen de la SESIÓN, nunca del cuerpo de la petición.
 * - Se guardan en la base LOCAL (sn_cotizacion / sn_cotizacion_detalle) hasta
 *   conocer el procedimiento real de cotización y venta.
 */
const db = require('./db');
const erp = require('./erp');
const { buscarArticulos } = require('./articulos');
const { CATEGORIAS, sucursales } = require('./catalogos');
const servicios = require('./servicios');

const CREDITOS = [0, 8, 15, 30, 45, 60, 90, 120];
const MAX_PARTIDAS = 50;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const txt = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

const TIPOS = ['llanta', 'accesorio', 'servicio'];
const RE_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * El ERP a veces trae varias direcciones (separadas por coma, punto y coma o espacios)
 * o una truncada. Si hay separadores se queda la primera válida, o vacío si ninguna lo es.
 * Una sola dirección sin separadores se devuelve tal cual (la valida el llamador).
 */
function limpiarCorreo(valor) {
  const t = txt(valor, 100);
  if (!/[,;\s]/.test(t)) return t;
  return t.split(/[,;\s]+/).find(x => RE_CORREO.test(x)) || '';
}

function limpiarPartida(p = {}) {
  const tipo = TIPOS.includes(p.tipo) ? p.tipo : 'llanta';
  const cantidad = parseInt(p.cantidad, 10);
  if (tipo === 'servicio') {
    const clave = txt(p.clave, 7).toUpperCase();   // del catálogo de servicios; vacía en un servicio libre
    return { tipo, ...(clave && { clave }), descripcion: txt(p.descripcion, 100), cantidad, precio: Math.round((Number(p.precio) || 0) * 100) / 100 };
  }
  return { tipo, clave: txt(p.clave, 7).toUpperCase(), cantidad };
}
const partidaValida = (p) => Number.isInteger(p.cantidad) && p.cantidad >= 1 && p.cantidad <= 9999 &&
  (p.tipo === 'servicio' ? p.descripcion && p.precio > 0 && p.precio <= 999999 : !!p.clave);

function validarEncabezado(b = {}) {
  const e = {};
  const categoria = parseInt(b.categoria, 10);
  if (!CATEGORIAS.some(c => c.id === categoria)) e.categoria = 'Categoría inválida';
  const diasCredito = parseInt(b.diasCredito, 10);
  if (!CREDITOS.includes(diasCredito)) e.diasCredito = 'Días de crédito inválidos';
  const cliente = b.cliente || {};
  const clienteNombre = txt(cliente.nombre, 90);
  if (!clienteNombre) e.cliente = 'Elige un cliente o "Cliente de mostrador"';
  const email = limpiarCorreo(cliente.email);
  if (email && !RE_CORREO.test(email)) e.email = 'Correo inválido';
  const partidas = (Array.isArray(b.partidas) ? b.partidas : []).map(limpiarPartida);
  if (!partidas.length) e.partidas = 'Agrega al menos una partida';
  else if (partidas.length > MAX_PARTIDAS) e.partidas = `Máximo ${MAX_PARTIDAS} partidas`;
  else if (partidas.some(p => !partidaValida(p))) e.partidas = 'Revisa las partidas: cantidades de 1 a 9,999 y los servicios con descripción y precio';
  const v = b.vehiculo || null;
  const vehiculo = v && txt(v.placas, 15) ? {
    placas: txt(v.placas, 15).toUpperCase().replace(/\s+/g, ''), marca: txt(v.marca, 50), modelo: txt(v.modelo, 60),
    anio: parseInt(v.anio, 10) || 0, color: txt(v.color, 30),
  } : null;
  const kmDigitos = String(b.km ?? '').replace(/[^\d]/g, '');
  const km = kmDigitos ? Math.min(parseInt(kmDigitos, 10), 9999999) : null;
  if (Object.keys(e).length) return { ok: false, errores: e };
  return { ok: true, datos: {
    id: parseInt(b.id, 10) || null, categoria, diasCredito, motivoCondiciones: txt(b.motivoCondiciones, 300),
    cliente: { clave: parseInt(cliente.clave, 10) || 0, nombre: clienteNombre, razon: txt(cliente.razon, 150), rfc: txt(cliente.rfc, 20).toUpperCase(),
      email, telefono: txt(cliente.telefono, 25) },
    fuente: ['erp', 'manual', 'mostrador'].includes(b.fuente) ? b.fuente : 'manual',
    notas: txt(b.notas, 500), partidas, vehiculo, km, observaciones: txt(b.observaciones, 500),
  } };
}

/**
 * Calcula partidas y totales. Las claves repetidas se suman en una sola partida;
 * los servicios del catálogo toman el precio de la sucursal; los libres (o de precio abierto),
 * el precio (sin IVA) que escribió el asesor.
 */
async function calcular({ partidas, categoria, diasCredito, sucursal }) {
  const articulos = partidas.filter(p => p.tipo !== 'servicio');
  const cantidades = new Map();
  for (const p of articulos) cantidades.set(p.clave, (cantidades.get(p.clave) || 0) + p.cantidad);
  const claves = [...cantidades.keys()];
  const r = claves.length
    ? await buscarArticulos({ claves: claves.join(','), categ: categoria, cred: diasCredito, conExistencia: 'true', limit: 200 })
    : { articulos: [] };
  const porClave = new Map(r.articulos.map(a => [a.clave, a]));
  const lineas = [], faltantes = [];
  claves.forEach(clave => {
    const a = porClave.get(clave);
    if (!a) { faltantes.push(clave); return; }
    const cantidad = cantidades.get(clave);
    lineas.push({
      tipo: a.grupo?.clase === 'L' ? 'accesorio' : 'llanta', clave, descripcion: a.descripcion, marca: a.marca, imagen: a.imagen, status: a.status, cantidad,
      grupo: a.grupo, mspn: a.mspn, existenciaSucursal: a.existencias[sucursal] || 0, existenciaRed: a.totalRed,
      precio: a.precio, importe: r2(a.precio.pneto * cantidad),
    });
  });
  partidas.filter(p => p.tipo === 'servicio').forEach(p => {
    const cat = p.clave ? servicios.precioDe(p.clave, sucursal) : null;
    const precio = cat ? cat.precio : p.precio;
    const iva = r2(precio * 0.16);
    lineas.push({ tipo: 'servicio', clave: p.clave || '', descripcion: cat ? cat.descripcion : p.descripcion, cantidad: p.cantidad,
      precio: { lista: precio, descuento: 0, promocion: 0, nc: 0, ncinf: 0, pventa: precio, iva, pneto: r2(precio + iva), usd: false },
      importe: r2((precio + iva) * p.cantidad) });
  });
  const subtotal = r2(lineas.reduce((s, l) => s + l.precio.pventa * l.cantidad, 0));
  const iva = r2(lineas.reduce((s, l) => s + l.precio.iva * l.cantidad, 0));
  return { lineas, faltantes, totales: { subtotal, iva, total: r2(subtotal + iva), piezas: lineas.reduce((s, l) => s + l.cantidad, 0) } };
}

/**
 * Candado de condiciones (servidor): la sucursal (la de la sesión, o la de la cotización al editarla)
 * y el asesor salen del servidor; las condiciones del cliente se vuelven a pedir al ERP de esa sucursal.
 */
async function condicionesAutorizadas(d, sesion, sucursalId = sesion.sucursalId) {
  const suc = (await sucursales()).find(s => s.id === sucursalId);
  if (!suc) return { error: { sucursal: 'Elige tu sucursal de trabajo' } };
  let erpCat = 1, erpCred = 0, fuente = 'mostrador';
  if (d.cliente.clave) {
    const c = await erp.categoriaCliente(sucursalId, d.cliente.clave, { sinRespaldo: true });   // null = no registrado en esta sucursal
    // El nombre debe ser el de ESA clave en el ERP: si no, las condiciones de un cliente se darían a otro.
    const delErp = c && await erp.buscarClientesERP(sucursalId, d.cliente.nombre).then(l => l.some(x => x.clave === d.cliente.clave), () => false);
    if (delErp) { erpCat = c.categoria; erpCred = c.diasCredito; fuente = 'erp'; }
  }
  // Un servicio sin precio de catálogo en la sucursal lleva precio del asesor: también lo autoriza el gerente.
  const precioLibre = d.partidas.some(p => p.tipo === 'servicio' && !(p.clave && servicios.precioDe(p.clave, suc.clave)));
  const distintas = d.categoria !== erpCat || d.diasCredito !== erpCred;
  const especiales = distintas || precioLibre;
  if (precioLibre && !d.motivoCondiciones) d.motivoCondiciones = 'Servicio con precio fuera de catálogo';
  if (distintas && !d.motivoCondiciones) {
    return { error: { condiciones: 'Las condiciones no coinciden con las del ERP de tu sucursal. Escribe el motivo para solicitarlas como condiciones especiales.' } };
  }
  const acceso = sesion.usuario.sucursales.find(s => s.sucursalId === sucursalId) || {};
  return { suc, erpCat, erpCred, especiales, fuente: especiales ? 'manual' : fuente, clavePiso: acceso.clavePiso || 0 };
}

// Permisos: el asesor solo ve y edita lo suyo; el gerente ve su(s) sucursal(es); el admin todo.
function puedeVer(c, sesion) {
  if (!sesion) return false;
  const u = sesion.usuario;
  if (u.rol === 'admin') return true;
  if (c.usuarioId === u.id) return true;
  return u.rol === 'gerente' && u.sucursales.some(s => s.sucursalId === c.sucursalId);
}
const puedeEditar = (c, sesion) => !!sesion && (sesion.usuario.rol === 'admin' || c.usuarioId === sesion.usuario.id);

async function guardar(body, sesion) {
  const v = validarEncabezado(body);
  if (!v.ok) return { estado: 400, errores: v.errores };
  const d = v.datos;
  // Al editar, dueño y sucursal son los de la cotización existente (un admin que corrige no se la "roba" al asesor).
  let ex = null;
  if (d.id) {
    [ex] = await db.escribirLocal('SELECT estado, usuario_id, sucursal_id FROM sn_cotizacion WHERE id = ?', [d.id]);
    if (!ex) return { estado: 404, errores: { id: 'La cotización no existe' } };
    if (!puedeEditar({ usuarioId: ex.usuario_id, sucursalId: ex.sucursal_id }, sesion)) return { estado: 403, errores: { id: 'Solo quien la hizo puede modificarla' } };
    if (ex.estado === 'vendida' || ex.estado === 'cancelada') return { estado: 409, errores: { id: `La cotización está ${ex.estado}; ya no se puede modificar` } };
  }
  const cond = await condicionesAutorizadas(d, sesion, ex ? ex.sucursal_id : sesion.sucursalId);
  if (cond.error) return { estado: 400, errores: cond.error };
  d.sucursal = cond.suc.clave;
  const calc = await calcular(d);
  if (calc.faltantes.length) return { estado: 400, errores: { partidas: `No existen: ${calc.faltantes.join(', ')}` } };

  const u = sesion.usuario;
  const veh = d.vehiculo || {};
  // Columnas que se actualizan al editar...
  const COMUN = `cliente_clave=?, cliente_nombre=?, cliente_rfc=?, cliente_email=?, cliente_telefono=?, categoria=?,
    dias_credito=?, condiciones_fuente=?, erp_categoria=?, erp_dias_credito=?, condiciones_especiales=?, motivo_condiciones=?,
    subtotal=?, iva=?, total=?, notas=?, cliente_razon=?, veh_placas=?, veh_marca=?,
    veh_modelo=?, veh_anio=?, veh_color=?, veh_km=?, observaciones=?`;
  const valoresComun = [d.cliente.clave, d.cliente.nombre, d.cliente.rfc, d.cliente.email, d.cliente.telefono,
    d.categoria, d.diasCredito, cond.fuente, cond.erpCat, cond.erpCred, cond.especiales ? 1 : 0,
    cond.especiales ? d.motivoCondiciones : '', calc.totales.subtotal, calc.totales.iva, calc.totales.total, d.notas,
    d.cliente.razon, veh.placas || '', veh.marca || '', veh.modelo || '', veh.anio || 0, veh.color || '', d.km, d.observaciones];
  let id = d.id;
  if (id) {
    await db.escribirLocal(`UPDATE sn_cotizacion SET ${COMUN}, autorizada=0, autorizo='', autorizo_usuario_id=0, autorizada_en=NULL, actualizada=NOW() WHERE id = ?`, [...valoresComun, id]);
    await db.escribirLocal('DELETE FROM sn_cotizacion_detalle WHERE cotizacion_id = ?', [id]);
  } else {
    // ...y las que solo se fijan al crear: sucursal y asesor (de la sesión).
    const r = await db.escribirLocal(
      `INSERT INTO sn_cotizacion SET fecha=NOW(), estado='guardada', actualizada=NOW(), sucursal=?, registra=?, sucursal_id=?, usuario_id=?,
         asesor_clave_piso=?, asesor_nombre=?, ${COMUN}`,
      [d.sucursal, u.clave, cond.suc.id, u.id, cond.clavePiso, txt(u.nombreCompleto, 90), ...valoresComun]);
    id = r.insertId;
  }
  const filas = calc.lineas.map((l, i) => [id, i + 1, l.tipo, l.clave, txt(l.descripcion, 100), l.cantidad, l.precio.lista, l.precio.descuento,
    l.precio.promocion, l.precio.nc, l.precio.pventa, l.precio.iva, l.precio.pneto, l.importe]);
  await db.escribirLocal(
    `INSERT INTO sn_cotizacion_detalle (cotizacion_id, linea, tipo, almcve, descripcion, cantidad, precio_lista, descuento, promocion, nc,
       precio_venta, iva, precio_neto, importe) VALUES ?`, [filas]);
  return { estado: d.id ? 200 : 201, cotizacion: await obtener(id) };
}

const folio = (c) => `COT-${String(c.sucursal).trim()}-${String(c.id).padStart(6, '0')}`;

/** Con `sesion` valida el acceso (null si no puede verla); sin ella es uso interno del servidor. */
async function obtener(id, sesion) {
  const [c] = await db.escribirLocal('SELECT * FROM sn_cotizacion WHERE id = ?', [parseInt(id, 10) || 0]);
  if (!c) return null;
  if (sesion && !puedeVer({ usuarioId: c.usuario_id, sucursalId: c.sucursal_id }, sesion)) return null;
  const det = await db.escribirLocal('SELECT * FROM sn_cotizacion_detalle WHERE cotizacion_id = ? ORDER BY linea', [c.id]);
  return {
    id: c.id, folio: folio(c), fecha: c.fecha, actualizada: c.actualizada, sucursal: String(c.sucursal).trim(),
    registra: String(c.registra).trim(), estado: String(c.estado).trim(), motivoCancelacion: c.motivo_cancelacion || '', notas: c.notas,
    usuarioId: c.usuario_id, sucursalId: c.sucursal_id,
    asesor: { nombre: c.asesor_nombre || String(c.registra).trim(), clavePiso: c.asesor_clave_piso },
    vehiculo: c.veh_placas ? { placas: c.veh_placas, marca: c.veh_marca, modelo: c.veh_modelo, anio: c.veh_anio, color: c.veh_color } : null,
    km: c.veh_km, observaciones: c.observaciones,
    cliente: { clave: c.cliente_clave, nombre: c.cliente_nombre, razon: c.cliente_razon, rfc: c.cliente_rfc, email: c.cliente_email, telefono: c.cliente_telefono },
    categoria: c.categoria, categoriaNombre: (CATEGORIAS.find(x => x.id === c.categoria) || {}).nombre || '',
    diasCredito: c.dias_credito, fuente: String(c.condiciones_fuente).trim(),
    auditoria: {
      erpCategoria: c.erp_categoria, erpCategoriaNombre: (CATEGORIAS.find(x => x.id === c.erp_categoria) || {}).nombre || '',
      erpDiasCredito: c.erp_dias_credito, especiales: !!c.condiciones_especiales, motivo: c.motivo_condiciones,
      autorizada: !!c.autorizada, autorizo: String(c.autorizo || '').trim(),
      origen: c.origen_sucursal_id ? { sucursalId: c.origen_sucursal_id, categoria: c.origen_categoria,
        categoriaNombre: (CATEGORIAS.find(x => x.id === c.origen_categoria) || {}).nombre || '', diasCredito: c.origen_dias_credito } : null,
    },
    totales: { subtotal: Number(c.subtotal), iva: Number(c.iva), total: Number(c.total), piezas: det.reduce((s, x) => s + x.cantidad, 0) },
    lineas: det.map(x => ({
      tipo: String(x.tipo || 'llanta'),
      clave: String(x.almcve).trim(), descripcion: x.descripcion, cantidad: x.cantidad, importe: Number(x.importe),
      precio: { lista: Number(x.precio_lista), descuento: Number(x.descuento), promocion: Number(x.promocion), nc: Number(x.nc),
        pventa: Number(x.precio_venta), iva: Number(x.iva), pneto: Number(x.precio_neto) },
    })),
  };
}

async function listar({ q, limit, especiales, mias } = {}, sesion) {
  const cond = ['1=1'], p = [];
  const u = sesion.usuario;
  if (u.rol === 'asesor' || String(mias) === '1') { cond.push('usuario_id = ?'); p.push(u.id); }
  else if (u.rol === 'gerente') {
    const ids = u.sucursales.map(s => s.sucursalId);
    cond.push(ids.length ? `sucursal_id IN (${ids.map(() => '?').join(',')})` : '0'); p.push(...ids);
  }
  if (String(especiales) === '1') cond.push('condiciones_especiales = 1');
  const t = txt(q, 60);
  if (t) { cond.push('(cliente_nombre LIKE ? OR cliente_rfc LIKE ? OR veh_placas LIKE ? OR id = ?)'); p.push('%' + t + '%', '%' + t + '%', '%' + t + '%', parseInt(t.replace(/\D/g, ''), 10) || -1); }
  const filas = await db.escribirLocal(
    `SELECT c.*, (SELECT SUM(cantidad) FROM sn_cotizacion_detalle d WHERE d.cotizacion_id = c.id) AS piezas
     FROM sn_cotizacion c WHERE ${cond.join(' AND ')} ORDER BY c.id DESC LIMIT ?`, [...p, Math.min(parseInt(limit, 10) || 100, 300)]);
  return filas.map(c => ({ id: c.id, folio: folio(c), fecha: c.fecha, sucursal: String(c.sucursal).trim(), registra: c.asesor_nombre || String(c.registra).trim(),
    cliente: c.cliente_nombre, placas: c.veh_placas, total: Number(c.total), piezas: Number(c.piezas) || 0, estado: String(c.estado).trim(),
    especiales: !!c.condiciones_especiales, autorizada: !!c.autorizada }));
}

/** Descarta (cancela) una cotización guardada. No se borra: queda en el histórico. */
async function descartar(id, motivo, sesion) {
  const [c] = await db.escribirLocal('SELECT estado, usuario_id, sucursal_id FROM sn_cotizacion WHERE id = ?', [parseInt(id, 10) || 0]);
  if (!c) return { estado: 404, error: 'La cotización no existe' };
  if (!puedeEditar({ usuarioId: c.usuario_id, sucursalId: c.sucursal_id }, sesion)) return { estado: 403, error: 'Solo quien la hizo puede descartarla' };
  const e = String(c.estado).trim();
  if (e === 'vendida') return { estado: 409, error: 'La cotización ya se vendió; no se puede descartar' };
  if (e === 'cancelada') return { estado: 200, cotizacion: await obtener(id, sesion) };
  await db.escribirLocal("UPDATE sn_cotizacion SET estado = 'cancelada', motivo_cancelacion = ?, actualizada = NOW() WHERE id = ?",
    [txt(motivo, 200), parseInt(id, 10)]);
  return { estado: 200, cotizacion: await obtener(id, sesion) };
}

/** El gerente de la sucursal (o el admin) autoriza las condiciones especiales. */
async function autorizar(id, sesion) {
  const [c] = await db.escribirLocal('SELECT id, estado, usuario_id, sucursal_id, condiciones_especiales FROM sn_cotizacion WHERE id = ?', [parseInt(id, 10) || 0]);
  if (!c) return { estado: 404, error: 'La cotización no existe' };
  const u = sesion.usuario;
  if (!(u.rol === 'admin' || (u.rol === 'gerente' && u.sucursales.some(s => s.sucursalId === c.sucursal_id)))) {
    return { estado: 403, error: 'Solo el gerente de la sucursal puede autorizar' };
  }
  if (u.rol === 'gerente' && c.usuario_id === u.id) return { estado: 403, error: 'No puedes autorizar tu propia cotización' };
  if (!c.condiciones_especiales) return { estado: 409, error: 'Esta cotización no tiene condiciones especiales' };
  const estado = String(c.estado).trim();
  if (estado === 'cancelada') return { estado: 409, error: 'La cotización está descartada' };
  if (estado === 'vendida') return { estado: 409, error: 'La cotización ya se vendió' };
  await db.escribirLocal('UPDATE sn_cotizacion SET autorizada = 1, autorizo = ?, autorizo_usuario_id = ?, autorizada_en = NOW(), actualizada = NOW() WHERE id = ?',
    [txt(u.clave, 20), u.id, c.id]);
  return { estado: 200, cotizacion: await obtener(c.id, sesion) };
}

async function marcarEnviada(id) {
  await db.escribirLocal("UPDATE sn_cotizacion SET estado = 'enviada', actualizada = NOW() WHERE id = ? AND estado = 'guardada'", [id]);
}

module.exports = { validarEncabezado, limpiarPartida, partidaValida, calcular, guardar, obtener, listar, marcarEnviada, descartar, autorizar,
  puedeVer, puedeEditar, folio, CREDITOS };

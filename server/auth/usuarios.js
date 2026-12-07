/**
 * Usuarios de Stock Nieto (base local). Modelo copiado de la app de servicio:
 * usuario + sucursales con su clave de asesor de piso del ERP, más rol.
 */
const db = require('../db');
const config = require('../config');
const pw = require('./contrasenas');
const sesiones = require('./sesiones');
const sistemaWeb = require('./sistemaWeb');
const asesoresErp = require('./asesoresErp');
const { sucursales } = require('../catalogos');

// Asesores y gerentes usan la contraseña de Sistema Web; aquí no tienen contraseña propia.
const esExterno = (f) => config.AUTH_SISTEMAWEB && f.rol !== 'admin';

const ROLES = ['asesor', 'gerente', 'admin'];
const MAX_INTENTOS = 5;
const MIN_BLOQUEO = 15;
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// Hash ficticio: si el usuario no existe, está inactivo o no tiene contraseña,
// se compara igual contra él para que el tiempo de respuesta no revele la existencia.
const HASH_FICTICIO = pw.hashear('x');

async function bitacora(evento, { usuarioId = null, clave = '', detalle = '', ip = '', agente = '' } = {}) {
  await db.escribirLocal('INSERT INTO sn_bitacora_acceso (usuario_id, clave, evento, detalle, ip, agente) VALUES (?, ?, ?, ?, ?, ?)',
    [usuarioId, txt(clave, 30), evento, txt(detalle, 200), txt(ip, 45), txt(agente, 200)]);
}

async function sucursalesDe(id) {
  const f = await db.escribirLocal('SELECT sucursal_id, clave_piso FROM sn_usuario_sucursal WHERE usuario_id = ? ORDER BY sucursal_id', [id]);
  return f.map(x => ({ sucursalId: x.sucursal_id, clavePiso: x.clave_piso }));
}

function publico(f, sucursales) {
  return {
    id: f.id, clave: f.clave, nombre: f.nombre, apellidos: f.apellidos, nombreCompleto: [f.nombre, f.apellidos].filter(Boolean).join(' '),
    correo: f.correo, rol: f.rol, activo: !!f.activo, debeCambiar: !esExterno(f) && !!f.debe_cambiar,
    tieneContrasena: esExterno(f) || !!f.password_hash, credencialSistemaWeb: esExterno(f),
    puesto: f.puesto, telefono: f.telefono, extension: f.extension, celular: f.celular, sucursales,
  };
}

async function filaPorClave(clave) {
  const [f] = await db.escribirLocal('SELECT * FROM sn_usuario WHERE clave = ?', [txt(clave, 30).toUpperCase()]);
  return f || null;
}
async function porId(id) {
  const [f] = await db.escribirLocal('SELECT * FROM sn_usuario WHERE id = ?', [parseInt(id, 10) || 0]);
  return f ? publico(f, await sucursalesDe(f.id)) : null;
}

async function iniciarSesion({ clave, password, ip = '', agente = '' }) {
  const meta = { clave, ip, agente };
  let f = await filaPorClave(clave);
  const malo = { estado: 401, error: 'Usuario o contraseña incorrectos' };
  if (!String(password || '')) return malo;   // nunca se manda a Sistema Web una contraseña vacía
  // Alta automática: asesores de piso del ERP y cuentas de patio (PATIOCEL…) que aún no existen aquí
  // entran con su contraseña de Sistema Web. Cualquier otro usuario lo da de alta el admin.
  const cl = txt(clave, 30).toUpperCase();
  const alta = !f && config.AUTH_SISTEMAWEB && /^[A-Z0-9._-]{3,30}$/.test(cl) ? await sucursalesParaAlta(cl) : [];
  if (alta.length) {
    let valida;
    try { valida = await sistemaWeb.validar(cl, password); }
    catch (e) {
      await bitacora('login_fallido', { ...meta, detalle: e.message });
      return { estado: 503, error: 'No se pudo validar con Sistema Web. Intenta de nuevo en un momento.' };
    }
    if (!valida) { await bitacora('login_fallido', { ...meta, detalle: 'alta automática: Sistema Web rechazó' }); return malo; }
    f = await altaAutomatica(cl, alta, meta);
    if (f) return entrar(f, meta);
  }
  if (!f || !f.activo) {
    await pw.verificar(password, await HASH_FICTICIO);
    await bitacora('login_fallido', { ...meta, detalle: f ? 'inactivo' : 'no existe' });
    return malo;
  }
  meta.usuarioId = f.id;
  if (f.bloqueado_hasta && new Date(String(f.bloqueado_hasta).replace(' ', 'T')) > new Date()) {
    return { estado: 423, error: `Cuenta bloqueada por intentos fallidos. Intenta de nuevo en ${MIN_BLOQUEO} minutos.` };
  }
  let valida;
  if (esExterno(f)) {
    try { valida = await sistemaWeb.validar(clave, password); }
    catch (e) {
      await bitacora('login_fallido', { ...meta, detalle: e.message });
      return { estado: 503, error: 'No se pudo validar con Sistema Web. Intenta de nuevo en un momento.' };
    }
  } else {
    if (!f.password_hash) {
      await pw.verificar(password, await HASH_FICTICIO);
      await bitacora('login_fallido', { ...meta, detalle: 'sin contraseña' });
      return { estado: 401, error: 'Tu usuario aún no tiene contraseña. Pídele al administrador una contraseña temporal.' };
    }
    valida = await pw.verificar(password, f.password_hash);
  }
  if (!valida) {
    // Conteo en la base (atómico): intentos en paralelo no se saltan el bloqueo.
    await db.escribirLocal('UPDATE sn_usuario SET intentos_fallidos = intentos_fallidos + 1 WHERE id = ?', [f.id]);
    const b = await db.escribirLocal(`UPDATE sn_usuario SET intentos_fallidos = 0, bloqueado_hasta = NOW() + INTERVAL ${MIN_BLOQUEO} MINUTE
      WHERE id = ? AND intentos_fallidos >= ?`, [f.id, MAX_INTENTOS]);
    await bitacora(b.affectedRows ? 'bloqueo' : 'login_fallido', meta);
    return malo;
  }
  return entrar(f, meta);
}

async function entrar(f, meta) {
  meta = { ...meta, usuarioId: f.id };
  await db.escribirLocal('UPDATE sn_usuario SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [f.id]);
  const sucursales = await sucursalesDe(f.id);
  const sucursalId = sucursales.length === 1 ? sucursales[0].sucursalId : 0;
  const { token, reemplazada } = await sesiones.crear({ usuarioId: f.id, sucursalId, ip: meta.ip, agente: meta.agente });
  if (reemplazada) await bitacora('sesion_reemplazada', meta);
  await bitacora('login_ok', meta);
  return { estado: 200, usuario: publico(f, sucursales), token, sucursalId, reemplazada };
}

const normSuc = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Sucursal de una cuenta de patio: PATIOCEL -> Celaya (clave), PATIOQUERETARO -> Querétaro (nombre). */
function sucursalDePatio(clave, lista) {
  const m = /^PATIO[._-]?([A-Z0-9]{2,})$/.exec(clave);
  if (!m) return null;
  const x = m[1];
  const exacta = lista.find(s => normSuc(s.clave) === x || normSuc(s.nombre) === x);
  if (exacta) return exacta;
  const prefijo = lista.filter(s => x.length >= 3 && normSuc(s.nombre).startsWith(x));
  return prefijo.length === 1 ? prefijo[0] : null;   // ambiguo = sin alta automática
}

/** Sucursales con que se da de alta `clave`, o [] si no es asesor del ERP ni cuenta de patio. */
async function sucursalesParaAlta(clave) {
  try {
    const p = sucursalDePatio(clave, await sucursales());
    if (p) return [{ sucursalId: p.id, clavePiso: null }];
    return await asesoresErp.sucursalesErpDe(clave);
  } catch (e) { console.error('[alta-auto]', e.message); return []; }
}

// Crea al asesor o patio que Sistema Web ya validó. El admin puede ajustar rol y sucursales en Usuarios.
async function altaAutomatica(clave, sucs, meta) {
  const r = await crearUsuario({ clave, nombre: clave, rol: 'asesor', sucursales: sucs }, 0, 'sistemaweb');
  if (r.estado !== 201 && r.estado !== 409) return null;
  const f = await filaPorClave(clave);   // 409: otro login simultáneo lo creó primero
  if (r.estado === 201) await bitacora('alta_automatica', { ...meta, usuarioId: f.id, detalle: `sucursales ${sucs.map(s => s.sucursalId).join(',')}` });
  return f && f.activo ? f : null;
}

async function cambiarPassword(usuarioId, actual, nueva, meta = {}) {
  const [f] = await db.escribirLocal('SELECT * FROM sn_usuario WHERE id = ?', [usuarioId]);
  if (!f) return { estado: 404, error: 'Usuario no encontrado' };
  if (esExterno(f)) return { estado: 400, error: 'Tu contraseña es la de Sistema Web; cámbiala allá.' };
  if (!(await pw.verificar(actual, f.password_hash))) return { estado: 400, error: 'La contraseña actual no es correcta' };
  const err = pw.validarNueva(nueva, f.clave);
  if (err) return { estado: 400, error: err };
  if (await pw.verificar(nueva, f.password_hash)) return { estado: 400, error: 'La nueva contraseña debe ser distinta a la actual' };
  await db.escribirLocal('UPDATE sn_usuario SET password_hash = ?, debe_cambiar = 0 WHERE id = ?', [await pw.hashear(nueva), f.id]);
  await bitacora('cambio_password', { ...meta, usuarioId: f.id, clave: f.clave });
  return { estado: 200 };
}

async function asignarTemporal(usuarioId, adminId, meta = {}) {
  const [f] = await db.escribirLocal('SELECT id, clave, rol FROM sn_usuario WHERE id = ?', [usuarioId]);
  if (!f) return { estado: 404, error: 'Usuario no encontrado' };
  if (esExterno(f)) return { estado: 400, error: 'Este usuario entra con su contraseña de Sistema Web.' };
  const temporal = pw.generarTemporal();
  await db.escribirLocal('UPDATE sn_usuario SET password_hash = ?, debe_cambiar = 1, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?',
    [await pw.hashear(temporal), f.id]);
  await sesiones.cerrarDeUsuario(f.id, 'reset_admin');
  await bitacora('reset_admin', { ...meta, usuarioId: f.id, clave: f.clave, detalle: `por usuario ${adminId}` });
  return { estado: 200, temporal };
}

function validarDatos(d = {}, nuevo) {
  const e = {};
  const clave = txt(d.clave, 30).toUpperCase();
  if (nuevo && !/^[A-Z0-9._-]{3,30}$/.test(clave)) e.clave = 'Usuario de 3 a 30 letras, números, punto o guion';
  const nombre = txt(d.nombre, 60);
  if (nuevo && !nombre) e.nombre = 'Escribe el nombre';
  if (d.rol !== undefined && !ROLES.includes(d.rol)) e.rol = 'Rol inválido';
  const correo = txt(d.correo, 120);
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) e.correo = 'Correo inválido';
  const sucursales = Array.isArray(d.sucursales) ? d.sucursales.map(s => ({
    sucursalId: parseInt(s.sucursalId, 10) || 0, clavePiso: s.clavePiso === '' || s.clavePiso == null ? null : parseInt(s.clavePiso, 10) || null,
  })).filter(s => s.sucursalId > 0) : undefined;
  return { errores: e, datos: { clave, nombre, apellidos: txt(d.apellidos, 60), correo, rol: d.rol, activo: d.activo, sucursales } };
}

async function guardarSucursales(id, sucursales) {
  await db.escribirLocal('DELETE FROM sn_usuario_sucursal WHERE usuario_id = ?', [id]);
  if (sucursales.length) {
    await db.escribirLocal('INSERT INTO sn_usuario_sucursal (usuario_id, sucursal_id, clave_piso) VALUES ?',
      [sucursales.map(s => [id, s.sucursalId, s.clavePiso])]);
  }
}

async function crearUsuario(d, adminId, origen = 'manual') {
  const { errores, datos } = validarDatos(d, true);
  if (Object.keys(errores).length) return { estado: 400, errores };
  if (await filaPorClave(datos.clave)) return { estado: 409, errores: { clave: 'Ese usuario ya existe' } };
  const r = await db.escribirLocal(
    'INSERT INTO sn_usuario (clave, nombre, apellidos, correo, rol, origen) VALUES (?, ?, ?, ?, ?, ?)',
    [datos.clave, datos.nombre, datos.apellidos, datos.correo, datos.rol || 'asesor', origen]);
  await guardarSucursales(r.insertId, datos.sucursales || []);
  return { estado: 201, usuario: await porId(r.insertId) };
}

async function actualizarUsuario(id, d, adminId) {
  const actual = await porId(id);
  if (!actual) return { estado: 404, errores: { id: 'Usuario no encontrado' } };
  const { errores, datos } = validarDatos(d, false);
  if (Object.keys(errores).length) return { estado: 400, errores };
  // El valor puede llegar como booleano, número o texto; "false", 0 o '0' desactivan.
  const activo = d.activo === undefined ? actual.activo : (d.activo === true || d.activo === 1 || d.activo === '1' || d.activo === 'true');
  // Un administrador no puede quitarse el acceso a sí mismo (se quedaría fuera del sistema).
  if (actual.id === parseInt(adminId, 10)) {
    if (!activo) return { estado: 400, errores: { general: 'No puedes desactivar tu propio usuario.' } };
    if (datos.rol && datos.rol !== 'admin') return { estado: 400, errores: { general: 'No puedes quitarte el rol de administrador a ti mismo.' } };
  }
  await db.escribirLocal('UPDATE sn_usuario SET nombre = ?, apellidos = ?, correo = ?, rol = ?, activo = ? WHERE id = ?', [
    datos.nombre || actual.nombre, d.apellidos !== undefined ? datos.apellidos : actual.apellidos,
    d.correo !== undefined ? datos.correo : actual.correo, datos.rol || actual.rol,
    activo ? 1 : 0, actual.id]);
  if (datos.sucursales) await guardarSucursales(actual.id, datos.sucursales);
  if (!activo && actual.activo) await sesiones.cerrarDeUsuario(actual.id, 'desactivado');
  return { estado: 200, usuario: await porId(actual.id) };
}

async function listarUsuarios({ q, sucursalId, rol } = {}) {
  const cond = ['1=1'], p = [];
  const t = txt(q, 60);
  if (t) { cond.push('(u.clave LIKE ? OR u.nombre LIKE ? OR u.apellidos LIKE ?)'); p.push(`%${t}%`, `%${t}%`, `%${t}%`); }
  if (ROLES.includes(rol)) { cond.push('u.rol = ?'); p.push(rol); }
  if (parseInt(sucursalId, 10)) { cond.push('EXISTS (SELECT 1 FROM sn_usuario_sucursal s WHERE s.usuario_id = u.id AND s.sucursal_id = ?)'); p.push(parseInt(sucursalId, 10)); }
  const filas = await db.escribirLocal(`SELECT u.* FROM sn_usuario u WHERE ${cond.join(' AND ')} ORDER BY u.nombre, u.apellidos LIMIT 500`, p);
  const suc = filas.length ? await db.escribirLocal(`SELECT * FROM sn_usuario_sucursal WHERE usuario_id IN (${filas.map(() => '?').join(',')})`, filas.map(f => f.id)) : [];
  return filas.map(f => publico(f, suc.filter(s => s.usuario_id === f.id).map(s => ({ sucursalId: s.sucursal_id, clavePiso: s.clave_piso }))));
}

async function actualizarPerfil(usuarioId, d = {}) {
  const correo = txt(d.correo, 120);
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { estado: 400, errores: { correo: 'Correo inválido' } };
  await db.escribirLocal('UPDATE sn_usuario SET puesto = ?, telefono = ?, extension = ?, celular = ?, correo = ? WHERE id = ?',
    [txt(d.puesto, 60) || 'Asesor de servicio', txt(d.telefono, 25), txt(d.extension, 10), txt(d.celular, 25), correo, usuarioId]);
  return { estado: 200, usuario: await porId(usuarioId) };
}

async function listarBitacora({ usuarioId, limit } = {}) {
  const p = [];
  let cond = '1=1';
  if (parseInt(usuarioId, 10)) { cond = 'b.usuario_id = ?'; p.push(parseInt(usuarioId, 10)); }
  return db.escribirLocal(
    `SELECT b.id, b.fecha, b.evento, b.clave, b.detalle, b.ip, b.agente, u.nombre, u.apellidos
     FROM sn_bitacora_acceso b LEFT JOIN sn_usuario u ON u.id = b.usuario_id
     WHERE ${cond} ORDER BY b.id DESC LIMIT ?`, [...p, Math.min(parseInt(limit, 10) || 200, 1000)]);
}

/**
 * Temporales de una vez para los usuarios activos de una sucursal (0 = todas), sin admins ni el propio admin.
 * Por omisión solo a quienes aún no tienen contraseña: restablecer a los demás les cierra la sesión.
 * Las temporales se devuelven una sola vez (para repartirlas); en la base queda solo el hash.
 */
async function asignarTemporalSucursal(sucursalId, adminId, { incluirConContrasena = false } = {}, meta = {}) {
  const suc = parseInt(sucursalId, 10) || 0;
  const cond = ['u.activo = 1', "u.rol <> 'admin'", 'u.id <> ?'];
  const p = [parseInt(adminId, 10) || 0];
  if (suc) { cond.push('EXISTS (SELECT 1 FROM sn_usuario_sucursal s WHERE s.usuario_id = u.id AND s.sucursal_id = ?)'); p.push(suc); }
  if (!incluirConContrasena) cond.push('u.password_hash IS NULL');
  const filas = await db.escribirLocal(`SELECT u.id, u.clave, u.nombre, u.apellidos FROM sn_usuario u WHERE ${cond.join(' AND ')} ORDER BY u.clave`, p);
  const res = [];
  for (const f of filas) {
    const r = await asignarTemporal(f.id, adminId, meta);
    if (r.estado === 200) res.push({ id: f.id, clave: f.clave, nombreCompleto: [f.nombre, f.apellidos].filter(Boolean).join(' '), temporal: r.temporal });
  }
  const conSuc = res.length ? await db.escribirLocal(`SELECT usuario_id, sucursal_id FROM sn_usuario_sucursal WHERE usuario_id IN (${res.map(() => '?').join(',')})`, res.map(x => x.id)) : [];
  return { estado: 200, usuarios: res.map(x => ({ ...x, sucursales: conSuc.filter(s => s.usuario_id === x.id).map(s => s.sucursal_id) })) };
}

module.exports = { ROLES, MAX_INTENTOS, MIN_BLOQUEO, porId, iniciarSesion, cambiarPassword, asignarTemporal, asignarTemporalSucursal, crearUsuario,
  actualizarUsuario, listarUsuarios, actualizarPerfil, bitacora, listarBitacora, sucursalDePatio };

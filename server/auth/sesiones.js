/**
 * Sesiones: token aleatorio (cookie) cuyo SHA-256 vive en sn_sesion.
 * Una sola sesión activa por usuario; cierre por inactividad.
 * Las cerradas se conservan para decirle al dispositivo anterior por qué.
 */
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');

const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const txt = (v, n) => String(v == null ? '' : v).slice(0, n);
const MAX_HORAS = 12;   // aunque se use sin parar, la sesión se renueva con login cada turno

async function crear({ usuarioId, sucursalId = 0, ip = '', agente = '' }) {
  const r = await db.escribirLocal(
    "UPDATE sn_sesion SET activa = 0, motivo_cierre = 'otra_sesion' WHERE usuario_id = ? AND activa = 1", [usuarioId]);
  const token = crypto.randomBytes(32).toString('base64url');
  await db.escribirLocal(
    'INSERT INTO sn_sesion (token_hash, usuario_id, sucursal_id, ip, agente) VALUES (?, ?, ?, ?, ?)',
    [hashToken(token), usuarioId, Number(sucursalId) || 0, txt(ip, 45), txt(agente, 200)]);
  return { token, reemplazada: r.affectedRows > 0 };
}

async function validar(token) {
  if (!token) return { motivo: 'sin_sesion' };
  const [f] = await db.escribirLocal(
    `SELECT id, usuario_id, sucursal_id, activa, motivo_cierre,
            TIMESTAMPDIFF(SECOND, ultimo_uso, NOW()) AS inactivo, TIMESTAMPDIFF(HOUR, creada, NOW()) AS horas
     FROM sn_sesion WHERE token_hash = ?`, [hashToken(token)]);
  if (!f) return { motivo: 'sin_sesion' };
  if (!f.activa) return { motivo: f.motivo_cierre || 'sin_sesion' };
  if (Number(f.inactivo) > config.SESION_INACTIVIDAD_MIN * 60 || Number(f.horas) >= MAX_HORAS) {
    await db.escribirLocal("UPDATE sn_sesion SET activa = 0, motivo_cierre = 'expirada' WHERE id = ?", [f.id]);
    return { motivo: 'expirada' };
  }
  if (Number(f.inactivo) > 30) await db.escribirLocal('UPDATE sn_sesion SET ultimo_uso = NOW() WHERE id = ?', [f.id]);
  return { sesionId: f.id, usuarioId: f.usuario_id, sucursalId: f.sucursal_id };
}

async function cerrar(token, motivo = 'logout') {
  if (!token) return;
  await db.escribirLocal('UPDATE sn_sesion SET activa = 0, motivo_cierre = ? WHERE token_hash = ? AND activa = 1', [motivo, hashToken(token)]);
}

async function cerrarDeUsuario(usuarioId, motivo) {
  await db.escribirLocal('UPDATE sn_sesion SET activa = 0, motivo_cierre = ? WHERE usuario_id = ? AND activa = 1', [motivo, usuarioId]);
}

async function cambiarSucursal(token, sucursalId) {
  await db.escribirLocal('UPDATE sn_sesion SET sucursal_id = ? WHERE token_hash = ? AND activa = 1', [Number(sucursalId) || 0, hashToken(token)]);
}

module.exports = { crear, validar, cerrar, cerrarDeUsuario, cambiarSucursal, hashToken };

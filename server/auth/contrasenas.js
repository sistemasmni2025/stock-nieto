/** Contraseñas: bcrypt costo 12. Nunca se guardan ni se devuelven en claro. */
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const COSTO = 12;
const MIN_LARGO = 8;
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

const hashear = (p) => bcrypt.hash(String(p), COSTO);
const verificar = async (p, hash) => (hash ? bcrypt.compare(String(p || ''), hash) : false);

function validarNueva(nueva, clave) {
  const p = String(nueva || '');
  if (p.length < MIN_LARGO) return `La contraseña debe tener al menos ${MIN_LARGO} caracteres`;
  if (p.length > 72) return 'La contraseña es demasiado larga';
  const k = String(clave || '').toLowerCase();
  if (k && p.toLowerCase().includes(k)) return 'La contraseña no puede contener tu usuario';
  return null;
}

function generarTemporal() {
  const b = crypto.randomBytes(10);
  return [...b].map(x => ALFABETO[x % ALFABETO.length]).join('');
}

module.exports = { hashear, verificar, validarNueva, generarTemporal, MIN_LARGO };

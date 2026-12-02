const config = require('../config');
const sesiones = require('./sesiones');
const usuarios = require('./usuarios');

const COOKIE = 'sn_sesion';
const MENSAJES = {
  sin_sesion: 'Inicia sesión para continuar.',
  otra_sesion: 'Tu sesión se abrió en otro dispositivo.',
  expirada: 'Tu sesión se cerró por inactividad.',
  logout: 'Cerraste sesión.',
  reset_admin: 'El administrador restableció tu contraseña. Inicia sesión de nuevo.',
  desactivado: 'Tu usuario está desactivado.',
  cambiar_password: 'Debes cambiar tu contraseña antes de continuar.',
  sin_permiso: 'No tienes permiso para esta acción.',
};

function leerCookie(req) {
  const h = req.headers.cookie || '';
  const m = h.split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : '';
}
const atributos = () => `HttpOnly; Path=/; SameSite=Lax${config.COOKIE_SEGURA ? '; Secure' : ''}`;
const ponerCookie = (res, token) => res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; ${atributos()}`);
const borrarCookie = (res) => res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0; ${atributos()}`);

async function cargarSesion(req, res, next) {
  req.sesion = null;
  req.motivoSesion = 'sin_sesion';
  const token = leerCookie(req);
  if (!token) return next();
  try {
    const v = await sesiones.validar(token);
    if (v.motivo) { req.motivoSesion = v.motivo; return next(); }
    const usuario = await usuarios.porId(v.usuarioId);
    if (!usuario || !usuario.activo) { await sesiones.cerrar(token, 'desactivado'); req.motivoSesion = 'desactivado'; return next(); }
    // Si a un usuario no admin le quitaron la sucursal con la sesión abierta, vuelve a "sin sucursal elegida".
    const sigueAsignada = usuario.rol === 'admin' || usuario.sucursales.some(s => s.sucursalId === v.sucursalId);
    req.sesion = { token, usuario, sucursalId: sigueAsignada ? v.sucursalId : 0 };
  } catch (e) {
    console.error('[sesion]', e.message);
  }
  next();
}

function requiereSesion({ roles = [], permitirCambio = false } = {}) {
  return (req, res, next) => {
    if (!req.sesion) return res.status(401).json({ error: MENSAJES[req.motivoSesion] || MENSAJES.sin_sesion, motivo: req.motivoSesion });
    if (req.sesion.usuario.debeCambiar && !permitirCambio) return res.status(403).json({ error: MENSAJES.cambiar_password, motivo: 'cambiar_password' });
    if (roles.length && !roles.includes(req.sesion.usuario.rol)) return res.status(403).json({ error: MENSAJES.sin_permiso, motivo: 'sin_permiso' });
    next();
  };
}

function exigeEncabezado(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Stock-Nieto') !== '1') return res.status(403).json({ error: 'Petición no permitida.' });
  next();
}

module.exports = { cargarSesion, requiereSesion, exigeEncabezado, ponerCookie, borrarCookie, leerCookie, MENSAJES };

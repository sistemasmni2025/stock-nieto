const express = require('express');
const usuarios = require('../auth/usuarios');
const sesiones = require('../auth/sesiones');
const { ponerCookie, borrarCookie } = require('../auth/middleware');
const { sucursales } = require('../catalogos');
const { limitar } = require('../limite');

// Por IP (una sucursal comparte IP: el tope alcanza para todo el turno). El bloqueo por cuenta sigue en usuarios.js.
const limiteLogin = limitar({ max: 30, ventanaMin: 15, mensaje: 'Demasiados intentos de inicio de sesión desde esta red. Espera 15 minutos.' });

const meta = (req) => ({ ip: req.ip, agente: req.get('user-agent') || '' });

module.exports = ({ fallo, requiereSesion }) => {
  const r = express.Router();
  const conSesion = requiereSesion({ permitirCambio: true });

  async function respuestaYo(usuario, sucursalId) {
    const todas = await sucursales();
    const mias = usuario.rol === 'admin' && !usuario.sucursales.length
      ? todas.map(s => ({ sucursalId: s.id, clavePiso: null }))
      : usuario.sucursales;
    return {
      usuario, sucursalId,
      sucursales: mias.map(s => ({ ...s, ...(todas.find(t => t.id === s.sucursalId) || {}) }))
        .map(s => ({ sucursalId: s.sucursalId, clavePiso: s.clavePiso, clave: s.clave || '', nombre: s.nombre || `Sucursal ${s.sucursalId}` })),
    };
  }

  r.post('/auth/login', limiteLogin, async (req, res) => {
    try {
      const b = req.body || {};
      const x = await usuarios.iniciarSesion({ clave: b.clave, password: b.password, ...meta(req) });
      if (x.estado !== 200) return res.status(x.estado).json({ error: x.error });
      // Si la petición traía la sesión de OTRO usuario, esa sesión se cierra (no queda abierta en segundo plano).
      if (req.sesion && req.sesion.usuario.id !== x.usuario.id) await sesiones.cerrar(req.sesion.token, 'logout');
      ponerCookie(res, x.token);
      res.json({ ...(await respuestaYo(x.usuario, x.sucursalId)), reemplazada: x.reemplazada });
    } catch (e) { fallo(res, e, 'login'); }
  });

  r.post('/auth/logout', async (req, res) => {
    try {
      if (req.sesion) { await sesiones.cerrar(req.sesion.token, 'logout'); await usuarios.bitacora('logout', { usuarioId: req.sesion.usuario.id, clave: req.sesion.usuario.clave, ...meta(req) }); }
      borrarCookie(res);
      res.json({ ok: true });
    } catch (e) { fallo(res, e, 'logout'); }
  });

  r.get('/auth/yo', conSesion, async (req, res) => {
    try { res.json(await respuestaYo(req.sesion.usuario, req.sesion.sucursalId)); } catch (e) { fallo(res, e, 'yo'); }
  });

  r.post('/auth/password', conSesion, async (req, res) => {
    try {
      const b = req.body || {};
      const x = await usuarios.cambiarPassword(req.sesion.usuario.id, b.actual, b.nueva, meta(req));
      res.status(x.estado).json(x.estado === 200 ? { ok: true } : { error: x.error });
    } catch (e) { fallo(res, e, 'password'); }
  });

  r.post('/auth/sucursal', requiereSesion(), async (req, res) => {
    try {
      const id = parseInt((req.body || {}).sucursalId, 10) || 0;
      const yo = await respuestaYo(req.sesion.usuario, req.sesion.sucursalId);
      // 0 = "Todas las sucursales": solo el admin puede trabajar sin sucursal elegida.
      const todas = id === 0 && req.sesion.usuario.rol === 'admin';
      if (!todas && !yo.sucursales.some(s => s.sucursalId === id)) return res.status(403).json({ error: 'No tienes acceso a esa sucursal' });
      await sesiones.cambiarSucursal(req.sesion.token, id);
      res.json({ ...yo, sucursalId: id });
    } catch (e) { fallo(res, e, 'sucursal'); }
  });

  r.put('/auth/perfil', requiereSesion(), async (req, res) => {
    try {
      const x = await usuarios.actualizarPerfil(req.sesion.usuario.id, req.body || {});
      res.status(x.estado).json(x.estado === 200 ? { usuario: x.usuario } : { errores: x.errores });
    } catch (e) { fallo(res, e, 'perfil'); }
  });
  return r;
};

const express = require('express');
const usuarios = require('../auth/usuarios');

module.exports = ({ fallo, requiereSesion }) => {
  const r = express.Router();
  const admin = requiereSesion({ roles: ['admin'] });
  const meta = (req) => ({ ip: req.ip, agente: req.get('user-agent') || '' });

  r.get('/usuarios', admin, async (req, res) => {
    try { res.json({ usuarios: await usuarios.listarUsuarios(req.query) }); } catch (e) { fallo(res, e, 'usuarios'); }
  });
  r.get('/usuarios/bitacora', admin, async (req, res) => {
    try { res.json({ eventos: await usuarios.listarBitacora(req.query) }); } catch (e) { fallo(res, e, 'bitacora'); }
  });
  r.post('/usuarios', admin, async (req, res) => {
    try { const x = await usuarios.crearUsuario(req.body || {}, req.sesion.usuario.id); res.status(x.estado).json(x); } catch (e) { fallo(res, e, 'crear-usuario'); }
  });
  r.put('/usuarios/:id', admin, async (req, res) => {
    try { const x = await usuarios.actualizarUsuario(req.params.id, req.body || {}, req.sesion.usuario.id); res.status(x.estado).json(x); } catch (e) { fallo(res, e, 'editar-usuario'); }
  });
  r.post('/usuarios/importar', admin, async (req, res) => {
    try { res.json(await require('../auth/importar').importar((req.body || {}).usuarios, { adminId: req.sesion.usuario.id })); }
    catch (e) { fallo(res, e, 'importar'); }
  });
  // Antes de /usuarios/:id/... para que "sucursal" no se tome como id.
  r.post('/usuarios/password-temporal-sucursal', admin, async (req, res) => {
    try {
      const b = req.body || {};
      const x = await usuarios.asignarTemporalSucursal(b.sucursalId, req.sesion.usuario.id, { incluirConContrasena: b.incluirConContrasena === true }, meta(req));
      res.set('Cache-Control', 'no-store').status(x.estado).json(x);
    } catch (e) { fallo(res, e, 'temporal-sucursal'); }
  });
  r.post('/usuarios/:id/password-temporal', admin, async (req, res) => {
    try { const x = await usuarios.asignarTemporal(parseInt(req.params.id, 10), req.sesion.usuario.id, meta(req)); res.status(x.estado).json(x); }
    catch (e) { fallo(res, e, 'temporal'); }
  });
  return r;
};

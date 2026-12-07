const express = require('express');
const { opciones, registrarVC } = require('../ventasCaidas');
const { limitar } = require('../limite');

const limiteVC = limitar({ max: 40, ventanaMin: 60 });

module.exports = ({ fallo }) => {
  const r = express.Router();
  r.get('/ventas-caidas/opciones', (req, res) => res.json(opciones()));
  r.post('/ventas-caidas', limiteVC, async (req, res) => {
    try {
      const cuerpo = { ...(req.body || {}) };
      if (req.sesion) cuerpo.usuario = req.sesion.usuario.clave.slice(0, 20);   // con sesión, firma el usuario real (el campo admite 20)
      const { estado, ...resto } = await registrarVC(cuerpo);
      res.status(estado).json(resto);
    } catch (e) { fallo(res, e, 'ventas-caidas'); }
  });
  return r;
};

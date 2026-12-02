const express = require('express');
const { obtenerCatalogos } = require('../catalogos');

module.exports = ({ horaSync, fallo }) => {
  const r = express.Router();
  r.get('/catalogos', async (req, res) => {
    try { res.json({ ...(await obtenerCatalogos()), sincronizado: horaSync() }); }
    catch (e) { fallo(res, e, 'catalogos'); }
  });
  return r;
};

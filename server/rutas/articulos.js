const path = require('path');
const express = require('express');
const config = require('../config');
const { buscarArticulos, detalleArticulo } = require('../articulos');

// Solo se piden PDFs al servidor GeneXus (lista blanca), nunca a otra dirección.
const ORIGEN_PDF = new URL(config.GENEXUS_URL);

async function proxyPdf(res, url) {
  const u = new URL(url, config.GENEXUS_URL);
  if (u.host !== ORIGEN_PDF.host || u.protocol !== ORIGEN_PDF.protocol) {
    return res.status(400).json({ error: 'Documento no permitido' });
  }
  const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) return res.status(404).json({ error: 'El documento no está disponible' });
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `inline; filename="${path.basename(u.pathname)}"`);
  res.send(Buffer.from(await r.arrayBuffer()));
}

module.exports = ({ horaSync, fallo }) => {
  const r = express.Router();

  r.get('/articulos', async (req, res) => {
    try { res.json({ ...(await buscarArticulos(req.query)), sincronizado: horaSync() }); }
    catch (e) { fallo(res, e, 'articulos'); }
  });

  r.get('/articulos/:cve', async (req, res) => {
    try {
      const a = await detalleArticulo(req.params.cve, req.query);
      if (!a) return res.status(404).json({ error: 'Artículo no encontrado' });
      res.json({ ...a, sincronizado: horaSync() });
    } catch (e) { fallo(res, e, 'detalle'); }
  });

  r.get('/ficha/:cve', async (req, res) => {
    try {
      const a = await detalleArticulo(req.params.cve);
      if (!a || !a.fichaDoc) return res.status(404).json({ error: 'Este artículo no tiene ficha técnica' });
      await proxyPdf(res, `/Existencias/Fichas/${encodeURIComponent(a.fichaDoc)}`);
    } catch (e) { fallo(res, e, 'ficha'); }
  });

  r.get('/campana-pdf', async (req, res) => {
    try { await proxyPdf(res, String(req.query.url || '')); }
    catch (e) { fallo(res, e, 'campana-pdf'); }
  });

  return r;
};

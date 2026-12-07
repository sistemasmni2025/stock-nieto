const path = require('path');
const express = require('express');
const config = require('../config');
const { buscarArticulos, detalleArticulo } = require('../articulos');
const { limitar } = require('../limite');

const MAX_PDF = 25 * 1024 * 1024;
const limitePdf = limitar({ max: 120, ventanaMin: 10 });

// Solo se piden PDFs al servidor GeneXus (lista blanca), nunca a otra dirección.
const ORIGEN_PDF = new URL(config.GENEXUS_URL);

async function proxyPdf(res, url) {
  const u = new URL(url, config.GENEXUS_URL);
  if (u.host !== ORIGEN_PDF.host || u.protocol !== ORIGEN_PDF.protocol || u.search || !/.pdf$/i.test(u.pathname)) {
    return res.status(400).json({ error: 'Documento no permitido' });
  }
  // redirect 'error': una redirección de GeneXus no puede llevar la petición a otro host.
  const r = await fetch(u, { signal: AbortSignal.timeout(20000), redirect: 'error' });
  if (!r.ok) return res.status(404).json({ error: 'El documento no está disponible' });
  if (Number(r.headers.get('content-length')) > MAX_PDF) return res.status(413).json({ error: 'El documento es demasiado grande' });
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_PDF) return res.status(413).json({ error: 'El documento es demasiado grande' });
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `inline; filename="${path.basename(u.pathname)}"`);
  res.send(buf);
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

  r.get('/ficha/:cve', limitePdf, async (req, res) => {
    try {
      const a = await detalleArticulo(req.params.cve);
      if (!a || !a.fichaDoc) return res.status(404).json({ error: 'Este artículo no tiene ficha técnica' });
      await proxyPdf(res, `/Existencias/Fichas/${encodeURIComponent(a.fichaDoc)}`);
    } catch (e) { fallo(res, e, 'ficha'); }
  });

  r.get('/campana-pdf', limitePdf, async (req, res) => {
    try { await proxyPdf(res, String(req.query.url || '')); }
    catch (e) { fallo(res, e, 'campana-pdf'); }
  });

  return r;
};

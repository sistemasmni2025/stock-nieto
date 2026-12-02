/**
 * Fotos de llantas. Los originales (carpeta de Nieto 360°, solo lectura) llegan
 * a pesar 16 MB; aquí se sirven reducidas a WebP y se guardan en `.cache/img`
 * para no volver a procesarlas.
 *   /img/llantas/BLT-758.jpg          → 480 px (detalle)
 *   /img/llantas/BLT-758.jpg?t=chica  → 128 px (listas)
 *   /img/llantas/BLT-758.jpg?t=grande → 1200 px (Mostrar al cliente)
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const config = require('./config');

const CACHE = path.join(__dirname, '..', '.cache', 'img');
const TAMANOS = { chica: 128, media: 480, grande: 1200 };
const NOMBRE_VALIDO = /^[A-Za-z0-9._-]+\.(png|jpe?g|webp)$/i;
const enCurso = new Map();

async function generar(origen, destino, ancho) {
  await fs.promises.mkdir(path.dirname(destino), { recursive: true });
  const tmp = destino + '.' + process.pid + '.tmp';
  await sharp(origen, { limitInputPixels: false }).rotate()
    .resize({ width: ancho, height: ancho, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 }).toFile(tmp);
  await fs.promises.rename(tmp, destino);
}

async function servirImagen(req, res) {
  res.set('Cache-Control', 'no-store');   // los 404 no se guardan en el navegador
  const archivo = path.basename(String(req.params.archivo || ''));
  if (!NOMBRE_VALIDO.test(archivo)) return res.status(400).end();
  const origen = path.join(config.TIRES_DIR, archivo);
  const t = TAMANOS[req.query.t] ? req.query.t : 'media';
  const destino = path.join(CACHE, t, archivo.replace(/\.[^.]+$/, '') + '.webp');
  try {
    if (!fs.existsSync(destino)) {
      if (!fs.existsSync(origen)) return res.status(404).end();
      if (!enCurso.has(destino)) enCurso.set(destino, generar(origen, destino, TAMANOS[t]).finally(() => enCurso.delete(destino)));
      await enCurso.get(destino);
    }
    res.set('Cache-Control', 'public, max-age=86400');
    res.type('image/webp').sendFile(destino, { dotfiles: 'allow' });
  } catch (e) {
    console.warn('[imagen]', archivo, e.message);
    res.status(404).end();
  }
}

module.exports = { servirImagen };

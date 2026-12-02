/**
 * Stock Nieto — API de consulta de existencias y precios.
 * Solo lectura sobre la base de existencias (ver db.js).
 */
const path = require('path');
const fs = require('fs');
const express = require('express');
const config = require('./config');
const db = require('./db');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '50kb' }));

// Sesión por cookie: el inventario es público; el cotizador y la administración exigen sesión.
const { cargarSesion, requiereSesion, exigeEncabezado } = require('./auth/middleware');
app.set('trust proxy', 'loopback');
app.use('/api', exigeEncabezado, cargarSesion);

const horaSync = () => new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();

function fallo(res, error, donde) {
  console.error(`[${donde}]`, error.code || '', error.message);
  res.status(503).json({ error: 'No se pudo consultar la información. Intenta de nuevo.' });
}

app.get('/api/salud', async (req, res) => {
  try {
    await db.leer('SELECT 1 AS ok');
    res.json({ ok: true, base: config.DB_READ_DB, sincronizado: horaSync() });
  } catch (e) { fallo(res, e, 'salud'); }
});

// Rutas de negocio (se registran en módulos aparte).
const rutas = [
  ['./rutas/auth', '/api'],
  ['./rutas/usuarios', '/api'],
  ['./rutas/catalogos', '/api'],
  ['./rutas/articulos', '/api'],
  ['./rutas/exportar', '/api'],
  ['./rutas/ventasCaidas', '/api'],
  ['./rutas/cotizador', '/api'],
];
for (const [mod, base] of rutas) {
  const archivo = path.join(__dirname, mod + '.js');
  if (fs.existsSync(archivo)) app.use(base, require(mod)({ horaSync, fallo, requiereSesion }));
}

app.get('/img/llantas/:archivo', require('./imagenes').servirImagen);

// Frontend compilado.
const DIST = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

async function arrancar() {
  try {
    const r = await db.verificarPermisos();
    console.log(`[db] lectura ${config.DB_READ_HOST}/${config.DB_READ_DB} — ${r.local ? 'base local' : 'verificado SOLO LECTURA'}`);
  } catch (e) {
    console.error('[db] NO ARRANCO:', e.message);
    process.exit(1);
  }
  app.listen(config.PORT, () => console.log(`Stock Nieto en http://localhost:${config.PORT}`));
}

if (require.main === module) arrancar();
module.exports = { app };

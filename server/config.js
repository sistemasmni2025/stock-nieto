/**
 * Configuración desde `.env` en la raíz del proyecto.
 *
 * Se lee igual que el espejo de Nieto 360° (`espejo.js`): `CLAVE=valor`, el
 * valor tal cual (sin quitar comillas ni cortar en `#`), líneas con `#` al
 * inicio se ignoran. Así una contraseña con `#` o comillas no se rompe.
 * Las variables de entorno del proceso tienen prioridad.
 */
const fs = require('fs');
const path = require('path');

const ARCHIVO = path.join(__dirname, '..', '.env');

function leerArchivo(ruta) {
  const c = {};
  if (!fs.existsSync(ruta)) return c;
  for (const linea of fs.readFileSync(ruta, 'utf8').split(/\r?\n/)) {
    if (!linea.trim() || linea.trim().startsWith('#')) continue;
    const i = linea.indexOf('=');
    if (i < 0) continue;
    c[linea.slice(0, i).trim()] = linea.slice(i + 1).trim();
  }
  return c;
}

const archivo = leerArchivo(ARCHIVO);
const valor = (k, d) => process.env[k] ?? archivo[k] ?? d;

module.exports = {
  // Acceso genérico a cualquier clave del .env (p. ej. EMPRESA_RFC).
  valor,
  PORT: Number(valor('PORT', 4100)),

  // Lectura: producción con usuario de solo lectura, o el espejo local.
  DB_READ_HOST: valor('DB_READ_HOST', '127.0.0.1'),
  DB_READ_PORT: Number(valor('DB_READ_PORT', 3306)),
  DB_READ_USER: valor('DB_READ_USER'),
  DB_READ_PASS: valor('DB_READ_PASS'),
  DB_READ_DB: valor('DB_READ_DB', 'existencias_espejo'),

  // Escritura: solo ventas caídas, y solo en base local mientras se prueba.
  DB_WRITE_HOST: valor('DB_WRITE_HOST', '127.0.0.1'),
  DB_WRITE_PORT: Number(valor('DB_WRITE_PORT', 3306)),
  DB_WRITE_USER: valor('DB_WRITE_USER'),
  DB_WRITE_PASS: valor('DB_WRITE_PASS'),
  DB_WRITE_DB: valor('DB_WRITE_DB'),

  // Inventario Michelin vive en otra base (`mllnt`).
  MICH_SCHEMA: valor('MICH_SCHEMA', 'mllnt'),
  // Fotos de llantas: carpeta de Nieto 360° (solo se lee).
  TIRES_DIR: valor('TIRES_DIR', 'C:/Users/SISTEMAS/Claude/Existencias/frontend/public/assets/tires'),
  // Servidor GeneXus del que salen fichas y PDFs de campaña.
  GENEXUS_URL: valor('GENEXUS_URL', 'http://multillantasnieto.net:8081'),

  // ERP: hosts de los web services por sucursal (solo se usan servicios de consulta).
  WS_HOSTS_FILE: valor('WS_HOSTS_FILE', 'C:/Users/SISTEMAS/Claude/Existencias/ws-hosts.json'),

  // Correo de cotizaciones. Mientras exista MAIL_PRUEBA, todo envío se redirige ahí.
  MAIL_HOST: valor('MAIL_HOST'),
  MAIL_PORT: Number(valor('MAIL_PORT', 587)),
  MAIL_USER: valor('MAIL_USER'),
  MAIL_PASS: valor('MAIL_PASS'),
  MAIL_FROM: valor('MAIL_FROM', 'Multillantas Nieto <cotizaciones@mni.com.mx>'),
  MAIL_PRUEBA: valor('MAIL_PRUEBA'),
  MAIL_REAL: valor('MAIL_REAL', 'off'),   // 'on' solo cuando se autorice enviar a clientes reales
  SESION_INACTIVIDAD_MIN: Number(valor('SESION_INACTIVIDAD_MIN', 30)) || 30,
  COOKIE_SEGURA: String(valor('COOKIE_SEGURA', 'off')).toLowerCase() === 'on',
  // Asesores y gerentes entran con su usuario de Sistema Web; el admin, con su contraseña local.
  AUTH_SISTEMAWEB: String(valor('AUTH_SISTEMAWEB', 'on')).toLowerCase() === 'on',
  SISTEMAWEB_URL: valor('SISTEMAWEB_URL', 'http://multillantasnieto.net:8081/SistemaWeb'),
};

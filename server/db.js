/**
 * Acceso a MySQL.
 *
 * REGLA DE ORO: producción es solo lectura. Dos candados:
 *  1) `leer()` rechaza cualquier sentencia que no sea SELECT / SHOW / WITH.
 *  2) Al arrancar, `verificarPermisos()` revisa SHOW GRANTS del usuario de
 *     lectura (si la base no es local) y se niega a seguir si puede escribir.
 * La única escritura del sistema (ventas caídas) usa otro pool y solo se
 * permite contra una base local.
 */
const mysql = require('mysql2/promise');
const config = require('./config');

const EMPIEZA_LECTURA = /^\s*(select|show|with)\b/i;
const PROHIBIDO = /\b(insert|update|delete|replace|drop|alter|create|truncate|grant|revoke|call|lock|unlock|set|handler|load|rename|outfile|dumpfile)\b/i;
const LOCAL = /^(127\.0\.0\.1|localhost|::1)$/i;

function esSoloLectura(sql) {
  const s = String(sql || '');
  // Se ignora lo que va entre comillas: LIKE '%update%' es un dato, no una orden.
  const sinTextos = s.replace(/'(?:[^'\\]|\\.)*'/g, "''").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  if (sinTextos.includes(';')) return false;
  return EMPIEZA_LECTURA.test(sinTextos) && !PROHIBIDO.test(sinTextos);
}

let lectura = null;
function poolLectura() {
  if (!lectura) {
    lectura = mysql.createPool({
      host: config.DB_READ_HOST, port: config.DB_READ_PORT,
      user: config.DB_READ_USER, password: config.DB_READ_PASS, database: config.DB_READ_DB,
      connectionLimit: 10, waitForConnections: true, dateStrings: true, multipleStatements: false,
      connectTimeout: 10000,
    });
  }
  return lectura;
}

let escritura = null;
function poolEscritura() {
  if (!config.DB_WRITE_DB) throw new Error('Sin base local de escritura configurada (DB_WRITE_DB)');
  if (!LOCAL.test(config.DB_WRITE_HOST)) throw new Error('La escritura solo se permite en una base local');
  if (!escritura) {
    escritura = mysql.createPool({
      host: config.DB_WRITE_HOST, port: config.DB_WRITE_PORT,
      user: config.DB_WRITE_USER, password: config.DB_WRITE_PASS, database: config.DB_WRITE_DB,
      connectionLimit: 2, dateStrings: true, multipleStatements: false,
    });
  }
  return escritura;
}

async function leer(sql, params = []) {
  if (!esSoloLectura(sql)) throw new Error('Bloqueado: solo se permiten consultas de lectura');
  const [filas] = await poolLectura().query(sql, params);
  return filas;
}

async function escribirLocal(sql, params = []) {
  const [r] = await poolEscritura().query(sql, params);
  return r;
}

async function verificarPermisos() {
  if (LOCAL.test(config.DB_READ_HOST)) return { local: true };
  const filas = await leer('SHOW GRANTS');
  const permisos = filas.map(f => Object.values(f)[0]).join(' ; ');
  const peligrosos = ['INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'CREATE', 'TRUNCATE',
    'REPLACE', 'ALL PRIVILEGES', 'SUPER', 'GRANT OPTION'];
  const hallados = peligrosos.filter(p => new RegExp(`\\b${p.replace(' ', '\\s+')}\\b`, 'i').test(permisos));
  if (hallados.length) {
    throw new Error(`El usuario de lectura tiene permisos de escritura (${hallados.join(', ')}). ` +
      'Stock Nieto exige un usuario de solo lectura.');
  }
  return { local: false };
}

async function cerrar() {
  await Promise.all([lectura && lectura.end(), escritura && escritura.end()]);
  lectura = escritura = null;
}

module.exports = { esSoloLectura, leer, escribirLocal, verificarPermisos, cerrar };

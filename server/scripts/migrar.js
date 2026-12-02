/**
 * Migración idempotente de la base LOCAL (stock_nieto_local). Nunca toca producción.
 * Uso: npm run migrar
 */
const db = require('../db');

const TABLAS = [
  `CREATE TABLE IF NOT EXISTS sn_usuario (
     id INT AUTO_INCREMENT PRIMARY KEY,
     clave VARCHAR(30) NOT NULL,
     nombre VARCHAR(60) NOT NULL,
     apellidos VARCHAR(60) NOT NULL DEFAULT '',
     correo VARCHAR(120) NOT NULL DEFAULT '',
     rol VARCHAR(10) NOT NULL DEFAULT 'asesor',
     activo TINYINT NOT NULL DEFAULT 1,
     password_hash VARCHAR(100) NULL,
     debe_cambiar TINYINT NOT NULL DEFAULT 1,
     intentos_fallidos SMALLINT NOT NULL DEFAULT 0,
     bloqueado_hasta DATETIME NULL,
     origen VARCHAR(10) NOT NULL DEFAULT 'manual',
     puesto VARCHAR(60) NOT NULL DEFAULT 'Asesor de servicio',
     telefono VARCHAR(25) NOT NULL DEFAULT '',
     extension VARCHAR(10) NOT NULL DEFAULT '',
     celular VARCHAR(25) NOT NULL DEFAULT '',
     creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     actualizado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
     UNIQUE KEY uq_sn_usuario_clave (clave)
   )`,
  `CREATE TABLE IF NOT EXISTS sn_usuario_sucursal (
     usuario_id INT NOT NULL,
     sucursal_id SMALLINT NOT NULL,
     clave_piso SMALLINT NULL,
     PRIMARY KEY (usuario_id, sucursal_id)
   )`,
  `CREATE TABLE IF NOT EXISTS sn_sesion (
     id INT AUTO_INCREMENT PRIMARY KEY,
     token_hash CHAR(64) NOT NULL,
     usuario_id INT NOT NULL,
     sucursal_id SMALLINT NOT NULL DEFAULT 0,
     activa TINYINT NOT NULL DEFAULT 1,
     motivo_cierre VARCHAR(20) NOT NULL DEFAULT '',
     creada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     ultimo_uso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     ip VARCHAR(45) NOT NULL DEFAULT '',
     agente VARCHAR(200) NOT NULL DEFAULT '',
     UNIQUE KEY uq_sn_sesion_token (token_hash),
     KEY (usuario_id, activa)
   )`,
  `CREATE TABLE IF NOT EXISTS sn_bitacora_acceso (
     id INT AUTO_INCREMENT PRIMARY KEY,
     usuario_id INT NULL,
     clave VARCHAR(30) NOT NULL DEFAULT '',
     evento VARCHAR(20) NOT NULL,
     detalle VARCHAR(200) NOT NULL DEFAULT '',
     ip VARCHAR(45) NOT NULL DEFAULT '',
     agente VARCHAR(200) NOT NULL DEFAULT '',
     fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     KEY (usuario_id, fecha), KEY (fecha)
   )`,
];

// Columnas agregadas a tablas existentes: [tabla, columna, definición].
const COLUMNAS = [
  ['sn_cotizacion', 'usuario_id', 'INT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'asesor_clave_piso', 'SMALLINT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'asesor_nombre', "VARCHAR(90) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'cliente_razon', "VARCHAR(150) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_placas', "VARCHAR(15) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_marca', "VARCHAR(50) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_modelo', "VARCHAR(60) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_anio', 'SMALLINT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'veh_color', "VARCHAR(30) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_km', 'INT NULL'],
  ['sn_cotizacion', 'observaciones', "VARCHAR(500) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'autorizo_usuario_id', 'INT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'autorizada_en', 'DATETIME NULL'],
  ['sn_cotizacion_detalle', 'tipo', "VARCHAR(10) NOT NULL DEFAULT 'llanta'"],
];
// Cambios de tipo (siempre seguros de repetir): [tabla, sentencia]. Solo se aplican si la tabla existe.
const AJUSTES = [
  ['sn_cotizacion_detalle', 'ALTER TABLE sn_cotizacion_detalle MODIFY descripcion VARCHAR(100) NOT NULL'],
];

async function existeTabla(t) {
  const r = await db.escribirLocal('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [t]);
  return Number(r[0].n) > 0;
}
async function existeColumna(t, c) {
  const r = await db.escribirLocal('SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [t, c]);
  return Number(r[0].n) > 0;
}

async function migrar({ log = console.log } = {}) {
  for (const sql of TABLAS) await db.escribirLocal(sql);
  for (const [t, c, def] of COLUMNAS) {
    if (!(await existeTabla(t))) { log(`(omitida) ${t} no existe`); continue; }
    if (!(await existeColumna(t, c))) { await db.escribirLocal(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); log(`+ ${t}.${c}`); }
  }
  for (const [t, sql] of AJUSTES) {
    if (!(await existeTabla(t))) { log(`(omitido) ${t} no existe`); continue; }
    await db.escribirLocal(sql);
  }
  log('Migración local lista.');
}

if (require.main === module) {
  migrar().then(() => db.cerrar()).catch(e => { console.error(e.message); db.cerrar(); process.exit(1); });
}
module.exports = { migrar };

// Crea usuarios (rol asesor, sin contraseña) con los asesores de piso del ERP de cada sucursal.
// Solo LEE del ERP (aclientesos Tp A); escribe únicamente en la base local.
// Uso: node server/scripts/importar-asesores-erp.js            (vista previa, no crea nada)
//      node server/scripts/importar-asesores-erp.js --aplicar  (crea los que no existan)
const fs = require('fs');
const db = require('../db');
const config = require('../config');
const erp = require('../erp');
const { migrar } = require('./migrar');
const usuarios = require('../auth/usuarios');
const { armarUsuarios } = require('../auth/asesoresErp');

(async () => {
  const aplicar = process.argv.includes('--aplicar');
  await migrar({ log: () => {} });
  const hosts = JSON.parse(fs.readFileSync(config.WS_HOSTS_FILE, 'utf8')).sucursales || {};
  const asesores = [];
  const fallas = [];
  for (const [id, servicios] of Object.entries(hosts)) {
    if (!servicios.acategoriacliente) continue;
    try { (await erp.asesoresPiso(Number(id))).forEach((a) => asesores.push({ sucursalId: Number(id), ...a })); }
    catch (e) { fallas.push({ sucursalId: Number(id), error: e.message }); }
  }
  // Una persona que ya existe (mismo nombre completo) no se duplica; su clave tampoco se reutiliza.
  const existentes = await usuarios.listarUsuarios({});
  const nombreDe = (u) => `${u.nombre} ${u.apellidos || ''}`.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const ya = new Set(existentes.map(nombreDe));
  const nuevos = armarUsuarios(asesores, new Set(existentes.map((u) => u.clave)))
    .filter((u) => !ya.has(nombreDe(u)));

  console.table(nuevos.map((u) => ({ clave: u.clave, nombre: `${u.nombre} ${u.apellidos}`,
    sucursales: u.sucursales.map((s) => `${s.sucursalId}:${s.clavePiso}`).join(' '), choque: u.chocoCon || '' })));
  if (fallas.length) console.log('Sucursales sin respuesta del ERP:', fallas);
  if (!aplicar) { console.log(`Vista previa: ${nuevos.length} por crear. Repite con --aplicar para crearlos.`); return db.cerrar(); }

  let creados = 0;
  const rechazados = [];
  for (const u of nuevos) {
    const r = await usuarios.crearUsuario({ ...u, rol: 'asesor' }, 0, 'erp');
    if (r.estado === 201) creados++; else rechazados.push({ clave: u.clave, errores: r.errores });
  }
  console.log({ creados, rechazados });
  await db.cerrar();
})().catch(async (e) => { console.error(e.message); await db.cerrar(); process.exit(1); });

const { test, after } = require('node:test');
const assert = require('node:assert');
const { buscarArticulos, detalleArticulo, armarConsulta, normalizarParams } = require('../articulos');
const db = require('../db');

after(() => db.cerrar());

async function oSaltar(t, fn) {
  try { return await fn(); } catch (e) {
    if (/ECONNREFUSED|ER_ACCESS|ETIMEDOUT|ENOTFOUND/.test(e.code || e.message)) { t.skip('sin base de datos'); return null; }
    throw e;
  }
}

test('la consulta generada pasa el candado de solo lectura', () => {
  const { sql } = armarConsulta(normalizarParams({ q: '265 70 17', marca: 'michelin,otras', clase: 'auto' }));
  assert.ok(db.esSoloLectura(sql));
});

test('con fotos, el orden pone primero lo que tiene foto (escapado) y sigue siendo de solo lectura', () => {
  const { sql, params } = armarConsulta(normalizarParams({}), ['BLT-758', "X'Y"]);
  assert.match(sql, /ORDER BY \(UPPER\(TRIM\(a\.almcve\)\) IN \('BLT-758','X\\'Y'\)/);
  assert.ok(!params.includes('BLT-758'));   // el resumen reusa params sin el ORDER BY
  assert.ok(db.esSoloLectura(sql));
});

test('medida 245 75 17 filtra por ancho/serie/rin', async (t) => {
  const r = await oSaltar(t, () => buscarArticulos({ q: '245 75 17', conExistencia: false }));
  if (!r) return;
  assert.ok(r.articulos.length > 0);
  assert.ok(r.articulos.every(a => a.medida.ancho === 245 && String(a.medida.serie) === '75' && a.medida.rin === 17));
});

test('BLT-758 trae precio, existencias por sucursal y detalle', async (t) => {
  const r = await oSaltar(t, () => buscarArticulos({ q: 'BLT-758', conExistencia: false }));
  if (!r) return;
  const a = r.articulos.find(x => x.clave === 'BLT-758');
  assert.ok(a, 'BLT-758 no apareció');
  assert.ok(a.precio.pneto > 0);
  assert.ok('QRO' in a.existencias);
  const d = await detalleArticulo('BLT-758');
  assert.strictEqual(d.reservas.length, 19);
});

test('con existencia solo trae artículos con stock o en proceso', async (t) => {
  const r = await oSaltar(t, () => buscarArticulos({ q: 'R17', conExistencia: true, limit: 200 }));
  if (!r) return;
  assert.ok(r.articulos.every(a => a.totalRed > 0 || a.enProceso > 0));
});

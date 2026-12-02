const { test, after } = require('node:test');
const assert = require('node:assert');
const { desactualizada, nombreMarca, obtenerCatalogos, CLASES } = require('../catalogos');
const { armarConsulta, normalizarParams } = require('../articulos');
const db = require('../db');

after(() => db.cerrar());

test('más de 90 min sin actualizar = desactualizada', () => {
  const ahora = new Date('2026-10-13T15:00:00');
  assert.strictEqual(desactualizada('2026-10-13 13:29:00', ahora, 2), true);
  assert.strictEqual(desactualizada('2026-10-13 13:31:00', ahora, 2), false);
});

test('León Paseo del Moral (9) y Bodega Joya (19) nunca se reportan', () => {
  const ahora = new Date('2026-10-13T15:00:00');
  assert.strictEqual(desactualizada('2023-07-07 18:11:01', ahora, 9), false);
  assert.strictEqual(desactualizada('2024-03-22 16:00:02', ahora, 19), false);
});

test('nombre de marca por código o por grupo', () => {
  assert.strictEqual(nombreMarca('BF', 'AUTO BFGOODRICH'), 'BFGoodrich');
  assert.strictEqual(nombreMarca('OM', 'AUTO BRIDGESTONE'), 'Bridgestone');
  assert.strictEqual(nombreMarca('OM', 'AUTO ASOCIADOS'), '');
});

test('la clase Accesorios existe pero no se muestra en el filtro de clases', async (t) => {
  assert.ok(CLASES.find(c => c.id === 'accesorios' && c.oculta && c.gruclas.join() === 'L'));
  try {
    const cat = await obtenerCatalogos();
    assert.ok(!cat.clases.some(c => c.id === 'accesorios'));
    assert.ok(cat.clases.some(c => c.id === 'auto'));
  } catch (e) {
    if (/ECONNREFUSED|ER_ACCESS|ETIMEDOUT|ENOTFOUND/.test(e.code || e.message)) return t.skip('sin base: ' + e.message);
    throw e;
  }
});

test('clase accesorios filtra por gruclas L en el SQL generado', () => {
  const { sql, params } = armarConsulta(normalizarParams({ clase: 'accesorios', q: 'valvula' }));
  assert.ok(sql.includes('g.gruclas IN (?)'));
  assert.ok(params.includes('L'));
});

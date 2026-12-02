const { test } = require('node:test');
const assert = require('node:assert');
const { calcularPreciosPanel, precioPanel, descPorCredito } = require('../precios');

// Valores esperados tomados del panel GeneXus en vivo (2026-10-14).
const promo = (o) => ({ promnreg: 1, promtipo: 'C', promstatus: 'T', promnc: 0, a2: [], a7: [], a1: [], a3: [], ...o });
const prod = (o) => ({ almstat: 'G', almrin: 17, almiva: 'S', almusd: 0, ...o });
const tres = (r) => [r.pventa, r.iva, r.pneto];

test('BAU-857 piso contado: promo 8% en cascada = 5,042.32', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'BAU-857', grucve: '08', almrin: 19, almplist: 5249.79, descCat: 10 }), 1,
    [promo({ a2: [{ categcve: 1, promda: 8 }] })]);
  assert.deepStrictEqual(tres(r), [4346.83, 695.49, 5042.32]);
});

test('BLT-758 piso contado sin promo = 3,549.46', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'BLT-758', grucve: '21', almplist: 4079.84, descCat: 25 }), 1, []);
  assert.deepStrictEqual(tres(r), [3059.88, 489.58, 3549.46]);
});

test('BAU-583: promoción de nota de crédito por clave = NC 20%, promo 0', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'BAU-583', grucve: '61', almplist: 5680, descCat: 25 }), 1,
    [promo({ promnc: 1, a2: [{ categcve: 1, promda: 0 }], a1: [{ almcve: 'BAU-583', promdea: 20 }] })]);
  assert.strictEqual(r.nc, 20);
  assert.strictEqual(r.promocion, 0);
  assert.deepStrictEqual(tres(r), [3408, 545.28, 3953.28]);
});

test('GAC-001: una promoción de NC posterior que no incluye la clave no agrega NC', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'GAC-001', grucve: 'GY', almplist: 6263.99, descCat: 43 }), 1, [
    promo({ promnreg: 611, a2: [{ categcve: 1, promda: 40 }], a1: [{ almcve: 'GAC-001', promdea: 0 }] }),
    promo({ promnreg: 633, promnc: 1, a2: [{ categcve: 1, promda: 0 }], a1: [{ almcve: 'BAU-583', promdea: 20 }] }),
  ]);
  assert.strictEqual(r.nc, 0);
  assert.strictEqual(r.promocion, 40);
  assert.deepStrictEqual(tres(r), [2142.28, 342.77, 2485.05]);
});

test('MAT-180: promoción aditiva (tipo A) suma al descuento', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'MAT-180', grucve: 'MT', almplist: 3554.23, descCat: 21 }), 1,
    [promo({ promtipo: 'A', a2: [{ categcve: 1, promda: 16 }], a1: [{ almcve: 'MAT-180', promdea: 0 }] })]);
  assert.deepStrictEqual(tres(r), [2239.16, 358.27, 2597.43]);
});

test('promoción de otra categoría no aplica', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'X', grucve: '21', almplist: 100, descCat: 0 }), 8,
    [promo({ a2: [{ categcve: 1, promda: 8 }] })]);
  assert.strictEqual(r.promocion, 0);
});

test('almiva N no cobra IVA', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'X', grucve: '1', almiva: 'N', almplist: 100, descCat: 0 }), 1, []);
  assert.strictEqual(r.iva, 0);
  assert.strictEqual(r.pneto, 100);
});

test('descuento según días de crédito (sub descn)', () => {
  const cd = { cgdesc: 10, cgdesc30: 8, cgdesc45: 6, cgdesc60: 4 };
  assert.deepStrictEqual([0, 15, 30, 45, 60].map(d => descPorCredito(cd, d)), [10, 10, 8, 6, 4]);
});

const catMap = { '21': { cgdesc: 25, cgdesc30: 25, cgdesc45: 25, cgdesc60: 25 } };
const fila = (st) => ({ Clave: 'X', grucve: '21', Status: st, almrin: 17, IVA_Flag: 'S', PLista: 100 });

test('status O sin filtro de existencia = precio de lista', () => {
  const r = precioPanel(fila('O'), { categ: 1, dcred: 0, conExistencia: false, promos: [], catMap });
  assert.strictEqual(r.pneto, 116);
  assert.strictEqual(r.forzadoALista, true);
});

test('status T lleva descuento con y sin filtro de existencia (fuente vigente)', () => {
  assert.strictEqual(precioPanel(fila('T'), { categ: 1, dcred: 0, conExistencia: true, promos: [], catMap }).pneto, 87);
  assert.strictEqual(precioPanel(fila('T'), { categ: 1, dcred: 0, conExistencia: false, promos: [], catMap }).pneto, 87);
});

test('status O en dólares: muestra lista en dólares pero vende a almplist (como el panel)', () => {
  const r = precioPanel({ ...fila('O'), almusd: 1, almplusd: 5 }, { categ: 1, dcred: 0, promos: [], catMap });
  assert.strictEqual(r.lista, 5);
  assert.strictEqual(r.pventa, 100);
});

test('NC informativa (prominf = 1): se reporta pero no baja el precio', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'A1', grucve: '21', almplist: 100, descCat: 0 }), 1,
    [promo({ promnc: 1, prominf: 1, a2: [{ categcve: 1, promda: 0 }], a1: [{ almcve: 'A1', promdea: 10 }] })]);
  assert.strictEqual(r.nc, 0);
  assert.strictEqual(r.ncinf, 10);
  assert.strictEqual(r.pventa, 100);
});

test('promociones por grupo se acumulan', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'A1', grucve: '21', almplist: 100, descCat: 0 }), 1, [
    promo({ promnreg: 1, a2: [{ categcve: 1, promda: 5 }], a3: [{ grucve: '21' }] }),
    promo({ promnreg: 2, a2: [{ categcve: 1, promda: 3 }], a3: [{ grucve: '21' }] }),
  ]);
  assert.strictEqual(r.promocion, 8);
  assert.strictEqual(r.pventa, 92);
});

test('promoción de NC por grupo suma a la NC', () => {
  const r = calcularPreciosPanel(prod({ almcve: 'A1', grucve: '21', almplist: 100, descCat: 0 }), 1,
    [promo({ promnc: 1, a2: [{ categcve: 1, promda: 10 }], a3: [{ grucve: '21' }] })]);
  assert.strictEqual(r.nc, 10);
  assert.strictEqual(r.promocion, 0);
  assert.strictEqual(r.pventa, 90);
});

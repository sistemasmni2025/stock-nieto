const { test } = require('node:test');
const assert = require('node:assert');
const servicios = require('../servicios');
const cot = require('../cotizaciones');

test('catálogo por sucursal: precio de la sucursal, sin los que no se ofrecen ahí', () => {
  const cel = servicios.catalogo('CEL'), ags = servicios.catalogo('AGS');
  assert.strictEqual(cel.find(s => s.clave === 'SP200').precio, 301.72);   // zona A
  assert.strictEqual(ags.find(s => s.clave === 'SP200').precio, 241.38);   // zona C
  assert.ok(cel.find(s => s.clave === 'PFACE'));                           // paquete solo en algunas sucursales
  assert.ok(!servicios.catalogo('SLP').find(s => s.clave === 'PFACE'));
  assert.ok(servicios.catalogo('IRC').find(s => s.clave === 'SP213'));     // IRAC del Excel = IRC en la app
  assert.strictEqual(cel.find(s => s.clave === 'SP205').abierto, true);    // "GENERAL": precio abierto
  assert.strictEqual(servicios.catalogo('BCE').filter(s => !s.abierto).length, 0);
});

test('calcular: el servicio de catálogo usa el precio de la sucursal, no el que manda el navegador', async () => {
  const partidas = [{ tipo: 'servicio', clave: 'SP213', descripcion: 'x', cantidad: 1, precio: 1 }].map(cot.limpiarPartida);
  const r = await cot.calcular({ partidas, categoria: 1, diasCredito: 0, sucursal: 'LEO' });
  assert.strictEqual(r.lineas[0].precio.pventa, 435.6);
  assert.strictEqual(r.lineas[0].descripcion, 'ALINEACION AUTO 1 EJE');
  assert.strictEqual(r.lineas[0].clave, 'SP213');
  // precio abierto: se respeta el del asesor
  const a = await cot.calcular({ partidas: [cot.limpiarPartida({ tipo: 'servicio', clave: 'SP205', descripcion: 'Frenos', cantidad: 1, precio: 500 })], categoria: 1, diasCredito: 0, sucursal: 'CEL' });
  assert.strictEqual(a.lineas[0].precio.pventa, 500);
});

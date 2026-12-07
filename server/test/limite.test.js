const { test } = require('node:test');
const assert = require('node:assert');
const { limitar } = require('../limite');

test('limitar: deja pasar max peticiones por llave y luego responde 429', () => {
  const mw = limitar({ max: 2, ventanaMin: 1 });
  const correr = (ip) => {
    const res = { codigo: 200, encabezados: {}, set(k, v) { this.encabezados[k] = v; }, status(c) { this.codigo = c; return this; }, json() { return this; } };
    let paso = false;
    mw({ ip }, res, () => { paso = true; });
    return { paso, res };
  };
  assert.ok(correr('1.1.1.1').paso);
  assert.ok(correr('1.1.1.1').paso);
  const tercera = correr('1.1.1.1');
  assert.strictEqual(tercera.paso, false);
  assert.strictEqual(tercera.res.codigo, 429);
  assert.ok(Number(tercera.res.encabezados['Retry-After']) > 0);
  assert.ok(correr('2.2.2.2').paso);   // otra IP tiene su propio conteo
});

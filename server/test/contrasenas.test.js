const { test } = require('node:test');
const assert = require('node:assert');
const c = require('../auth/contrasenas');

test('hash y verificación bcrypt', async () => {
  const h = await c.hashear('Llantas2026');
  assert.match(h, /^\$2[aby]\$12\$/);
  assert.strictEqual(await c.verificar('Llantas2026', h), true);
  assert.strictEqual(await c.verificar('otra', h), false);
  assert.strictEqual(await c.verificar('x', null), false);
});

test('reglas de contraseña nueva', () => {
  assert.match(c.validarNueva('corta', 'JPEREZ'), /8 caracteres/);
  assert.match(c.validarNueva('jperez123', 'JPEREZ'), /tu usuario/);
  assert.strictEqual(c.validarNueva('Nieto.2026', 'JPEREZ'), null);
});

test('temporal de 10 caracteres sin ambiguos', () => {
  const t = c.generarTemporal();
  assert.strictEqual(t.length, 10);
  assert.doesNotMatch(t, /[0O1lI]/);
  assert.notStrictEqual(t, c.generarTemporal());
});

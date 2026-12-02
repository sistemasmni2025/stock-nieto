const { test } = require('node:test');
const assert = require('node:assert');
const { esSoloLectura } = require('../db');

test('solo deja pasar SELECT/SHOW/WITH', () => {
  assert.ok(esSoloLectura('SELECT 1'));
  assert.ok(esSoloLectura('  show grants'));
  assert.ok(esSoloLectura('WITH x AS (SELECT 1) SELECT * FROM x'));
  assert.ok(esSoloLectura("SELECT * FROM almcat WHERE ALMNOM LIKE '%update%'"));
});

test('bloquea escritura, varias sentencias y trucos', () => {
  for (const s of [
    'INSERT INTO a VALUES(1)', 'update a set b=1', 'DELETE FROM a', 'DROP TABLE a',
    'SELECT 1; DELETE FROM a', 'CALL p()', 'SELECT * FROM a INTO OUTFILE "x"',
    'LOCK TABLES a READ', 'REPLACE INTO a VALUES(1)', 'SELECT 1 FOR UPDATE',
  ]) assert.ok(!esSoloLectura(s), s);
});

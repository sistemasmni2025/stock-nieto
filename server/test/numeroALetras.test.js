const { test } = require('node:test');
const assert = require('node:assert');
const { importeConLetra } = require('../numeroALetras');

const casos = [
  [12483.73, 'DOCE MIL CUATROCIENTOS OCHENTA Y TRES PESOS 73/100 M.N.'],
  [1, 'UN PESO 00/100 M.N.'],
  [100, 'CIEN PESOS 00/100 M.N.'],
  [101.5, 'CIENTO UN PESOS 50/100 M.N.'],
  [21000, 'VEINTIÚN MIL PESOS 00/100 M.N.'],
  [1000000, 'UN MILLÓN DE PESOS 00/100 M.N.'],
  [2345678.9, 'DOS MILLONES TRESCIENTOS CUARENTA Y CINCO MIL SEISCIENTOS SETENTA Y OCHO PESOS 90/100 M.N.'],
  [3549.46, 'TRES MIL QUINIENTOS CUARENTA Y NUEVE PESOS 46/100 M.N.'],
];
for (const [n, esperado] of casos) test(`${n} con letra`, () => assert.strictEqual(importeConLetra(n), esperado));

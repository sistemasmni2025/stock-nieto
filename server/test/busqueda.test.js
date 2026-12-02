const { test } = require('node:test');
const assert = require('node:assert');
const { interpretar } = require('../busqueda');

const casos = [
  ['265 70 17', { ancho: '265', serie: '70', rin: '17' }],
  ['265/70R17', { ancho: '265', serie: '70', rin: '17' }],
  ['265/70 r17', { ancho: '265', serie: '70', rin: '17' }],
  ['245/45ZR19', { ancho: '245', serie: '45', rin: '19' }],
  ['265/70/17', { ancho: '265', serie: '70', rin: '17' }],
  ['11R22.5', { ancho: '11', rin: '22.5' }],
  ['295/80R22.5', { ancho: '295', serie: '80', rin: '22.5' }],
  ['245 75', { ancho: '245', serie: '75' }],
  ['R17', { rin: '17' }],
  ['rin 22.5', { rin: '22.5' }],
  ['33X12.50R15', { texto: '33X12.50R15' }],
  ['16.9-28', { texto: '16.9-28' }],
  ['KO3', { texto: 'KO3' }],
  ['BLT-758', { texto: 'BLT-758' }],
  ['%pilot%sport%', { texto: 'pilot%sport' }],
  ['  ', {}],
];

for (const [q, esperado] of casos) {
  test(`interpreta "${q}"`, () => assert.deepStrictEqual(interpretar(q), esperado));
}

const test = require('node:test');
const assert = require('node:assert');
const { partirNombre, armarUsuarios } = require('../auth/asesoresErp');

test('separa nombres y apellidos', () => {
  assert.deepStrictEqual(partirNombre('JUAN CAMPANUR SANCHEZ'), { nombres: ['JUAN'], paterno: 'CAMPANUR', materno: 'SANCHEZ' });
  assert.deepStrictEqual(partirNombre('MARTHA ALICIA HERNANDEZ'), { nombres: ['MARTHA', 'ALICIA'], paterno: 'HERNANDEZ', materno: '' });
  assert.deepStrictEqual(partirNombre('SERGIO LUIS AGUILAR SEGURA'), { nombres: ['SERGIO', 'LUIS'], paterno: 'AGUILAR', materno: 'SEGURA' });
  assert.deepStrictEqual(partirNombre('ROSA DE LA CRUZ PEREZ'), { nombres: ['ROSA'], paterno: 'DE LA CRUZ', materno: 'PEREZ' });
  assert.deepStrictEqual(partirNombre('EMANUEL PEREZ'), { nombres: ['EMANUEL'], paterno: 'PEREZ', materno: '' });
});

test('clave: inicial + paterno, sin acentos ni eñe; choques con la inicial del materno', () => {
  const u = armarUsuarios([
    { sucursalId: 2, clave: 12, nombre: 'MARTHA ALICIA HERNANDEZ' },
    { sucursalId: 10, clave: 90, nombre: 'MARIO ALBERTO HERNANDEZ OLIVARES' },
    { sucursalId: 10, clave: 64, nombre: 'NUBIA MONTSERRAT AVIÑA BORRAYO' },
  ]);
  assert.deepStrictEqual(u.map((x) => x.clave), ['MHERNANDEZ', 'MHERNANDEZO', 'NAVINA']);
  assert.strictEqual(u[1].chocoCon, 'MHERNANDEZ');
  assert.strictEqual(u[2].nombre, 'Nubia Montserrat');
  assert.strictEqual(u[2].apellidos, 'Aviña Borrayo');
});

test('misma persona en dos sucursales es un solo usuario; claves ya ocupadas se respetan', () => {
  const u = armarUsuarios([
    { sucursalId: 3, clave: 19, nombre: 'JUAN CAMPANUR SANCHEZ' },
    { sucursalId: 4, clave: 7, nombre: 'Juan Campanur Sánchez' },
  ], new Set(['JCAMPANUR']));
  assert.strictEqual(u.length, 1);
  assert.strictEqual(u[0].clave, 'JCAMPANURS');
  assert.deepStrictEqual(u[0].sucursales, [{ sucursalId: 3, clavePiso: 19 }, { sucursalId: 4, clavePiso: 7 }]);
});

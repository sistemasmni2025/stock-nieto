const { test } = require('node:test');
const assert = require('node:assert');
const { emparejarSucursal, importar } = require('../auth/importar');

const suc = [{ id: 2, clave: 'QRO', nombre: 'Querétaro' }, { id: 3, clave: 'CEL', nombre: 'Celaya' }, { id: 15, clave: 'TLA', nombre: 'Tlalnepantla' }];
const mapa = { mllnqf: 2, mllncf: 3, mllntlf: 15 };

test('empareja por host del ERP, IP o nombre', () => {
  assert.strictEqual(emparejarSucursal({ dns: 'MLLNCF' }, mapa, suc), 3);
  assert.strictEqual(emparejarSucursal({ dns: 'x', nombre: 'QUERETARO' }, mapa, suc), 2);
  assert.strictEqual(emparejarSucursal({ nombre: 'Sucursal Tlalnepantla' }, mapa, suc), 15);
  assert.strictEqual(emparejarSucursal({ nombre: 'Monterrey' }, mapa, suc), 0);
  assert.strictEqual(emparejarSucursal({ clave: 'cel', nombre: 'Otra' }, mapa, suc), 3);
});

test('una sucursal de nombre vacío no empareja con cualquier nombre', () => {
  const conVacia = [{ id: 99, clave: 'XXX', nombre: '' }];
  assert.strictEqual(emparejarSucursal({ nombre: 'Monterrey' }, {}, conVacia), 0);
});

// Stubs: importar no toca la base, el ERP ni el archivo de hosts.
const todas = async () => [{ id: 3, clave: 'CEL', nombre: 'Celaya' }];
const mapaStub = { mllncf: 3 };
const usuarioA = { clave: 'JPEREZ', nombre: 'Juan', estatus: '1', clavePiso: 28, sucursales: [{ dns: 'MLLNCF' }] };

test('una fila que crearUsuario rechaza (400) aparece en rechazados; inactivos se cuenta', async () => {
  const lista = [usuarioA, { clave: 'BAJA', estatus: 'B', sucursales: [{ dns: 'MLLNCF' }] }];
  const crearUsuario = async () => ({ estado: 400, errores: { correo: 'Correo inválido' } });
  const res = await importar(lista, { validarPiso: false, deps: { sucursales: todas, mapa: mapaStub, crearUsuario } });
  assert.deepStrictEqual(res.rechazados, [{ clave: 'JPEREZ', errores: { correo: 'Correo inválido' } }]);
  assert.strictEqual(res.inactivos, 1);
  assert.strictEqual(res.creados, 0);
});

test('si el ERP falla, la sucursal queda en pisoNoVerificado y no en clavePisoInvalida', async () => {
  const lista = [usuarioA, { ...usuarioA, clave: 'OTRO' }];
  let llamadas = 0;
  const asesoresPiso = async () => { llamadas++; throw new Error('ERP caído'); };
  const crearUsuario = async () => ({ estado: 201 });
  const res = await importar(lista, { deps: { sucursales: todas, mapa: mapaStub, asesoresPiso, crearUsuario } });
  assert.deepStrictEqual(res.pisoNoVerificado, [3]);
  assert.deepStrictEqual(res.clavePisoInvalida, []);
  assert.strictEqual(llamadas, 1);
  assert.strictEqual(res.creados, 2);
});

test('con el ERP disponible, una clave de piso que no existe sí es inválida', async () => {
  const asesoresPiso = async () => [{ clave: 19, nombre: 'OTRO' }];
  const crearUsuario = async () => ({ estado: 201 });
  const res = await importar([usuarioA], { deps: { sucursales: todas, mapa: mapaStub, asesoresPiso, crearUsuario } });
  assert.deepStrictEqual(res.clavePisoInvalida, [{ clave: 'JPEREZ', sucursalId: 3, clavePiso: 28 }]);
  assert.deepStrictEqual(res.pisoNoVerificado, []);
});

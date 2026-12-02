const { test, after } = require('node:test');
const assert = require('node:assert');
const { validarVC, registrarVC } = require('../ventasCaidas');
const db = require('../db');

after(() => db.cerrar());

const base = { clave: 'BLT-758', sucursal: 1, cantidad: 2, cliente: 'Cliente de prueba', concepto: 'S', efectuada: 'N', origen: 'S', usuario: 'PRUEBA' };

test('valida campos requeridos', () => {
  const r = validarVC({ clave: '', sucursal: 99, cantidad: 0, cliente: ' ', concepto: 'X', efectuada: '?' });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(Object.keys(r.errores).sort(), ['cantidad', 'clave', 'cliente', 'concepto', 'efectuada', 'origen', 'sucursal', 'usuario']);
});

test('"¿Qué deseas realizar?" (origen) se exige y se guarda siempre', () => {
  assert.ok(validarVC({ ...base, origen: '' }).errores.origen);
  assert.strictEqual(validarVC({ ...base, efectuada: 'S', origen: 'M' }).datos.origen, 'M');
  assert.strictEqual(validarVC({ ...base, efectuada: 'N', origen: 'S' }).datos.origen, 'S');
});

test('pide confirmar si la sucursal tiene existencia y guarda al confirmar (base local)', async (t) => {
  let r;
  // Querétaro (combo 2) tiene BLT-758 en el espejo.
  try { r = await registrarVC({ ...base, sucursal: 2 }); } catch (e) { t.skip('sin base: ' + e.message); return; }
  assert.strictEqual(r.estado, 409);
  assert.ok(r.existencia > 0);
  const ok = await registrarVC({ ...base, sucursal: 2, confirmar: true, cliente: 'PRUEBA AUTOMATICA' });
  assert.strictEqual(ok.estado, 201);
  await db.escribirLocal("DELETE FROM ventascaidas WHERE VentasCaidasCliente = 'PRUEBA AUTOMATICA'");
});

test('medida no existente se guarda sin revisar existencia', async (t) => {
  let r;
  try { r = await registrarVC({ ...base, clave: 'NOEXIST', cliente: 'PRUEBA AUTOMATICA' }); } catch (e) { t.skip('sin base: ' + e.message); return; }
  assert.strictEqual(r.estado, 201);
  await db.escribirLocal("DELETE FROM ventascaidas WHERE VentasCaidasCliente = 'PRUEBA AUTOMATICA'");
});

test('guarda como GeneXus: SucursalId real, info de existencias y fecha vacía de venta', async (t) => {
  let r;
  try { r = await registrarVC({ ...base, sucursal: 1, cliente: 'PRUEBA AUTOMATICA', confirmar: true }); } catch (e) { t.skip('sin base: ' + e.message); return; }
  assert.strictEqual(r.estado, 201);
  const [f] = await db.escribirLocal("SELECT * FROM ventascaidas WHERE VentasCaidasCliente = 'PRUEBA AUTOMATICA'");
  assert.strictEqual(f.SucursalVcId, 3);           // combo 1 = Celaya = SucursalId 3
  assert.strictEqual(f.AlmCveVc, 'BLT-758');
  assert.strictEqual(f.VentasCaidasFechaVenta, '1000-01-01');
  assert.match(f.VentasCaidasInfo, /^ [A-Z ]+ : +\d+\.  |^Sin existencia en sucursales$/);
  await db.escribirLocal("DELETE FROM ventascaidas WHERE VentasCaidasCliente = 'PRUEBA AUTOMATICA'");
});

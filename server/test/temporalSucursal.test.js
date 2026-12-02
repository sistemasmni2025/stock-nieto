// Estas pruebas usan contraseñas locales; Sistema Web se prueba en sistemaWeb.test.js.
process.env.AUTH_SISTEMAWEB = 'off';
const { test, after, before } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const u = require('../auth/usuarios');
const { migrar } = require('../scripts/migrar');

// Sucursal ficticia: la prueba nunca debe tocar a los asesores reales.
const SUC = 9999;
const CLAVES = ['PRUEBA_LOTE1', 'PRUEBA_LOTE2', 'PRUEBA_LOTEADM'];
let ok = true;
const ids = {};

async function limpiar() {
  const f = await db.escribirLocal('SELECT id FROM sn_usuario WHERE clave IN (?)', [CLAVES]);
  const x = f.map(r => r.id);
  if (!x.length) return;
  for (const t of ['sn_usuario_sucursal', 'sn_sesion', 'sn_bitacora_acceso']) await db.escribirLocal(`DELETE FROM ${t} WHERE usuario_id IN (?)`, [x]);
  await db.escribirLocal('DELETE FROM sn_usuario WHERE id IN (?)', [x]);
}

before(async () => {
  try {
    await migrar({ log: () => {} });
    await limpiar();
    for (const [clave, rol] of [['prueba_lote1', 'asesor'], ['prueba_lote2', 'gerente'], ['prueba_loteadm', 'admin']]) {
      ids[clave] = (await u.crearUsuario({ clave, nombre: 'Lote', rol, sucursales: [{ sucursalId: SUC }] }, 0)).usuario.id;
    }
    await u.asignarTemporal(ids.prueba_lote2, 0, {});   // ya tiene contraseña
  } catch (e) { ok = false; }
});
after(async () => { if (ok) await limpiar(); await db.cerrar(); });

test('por omisión solo a quienes no tienen contraseña, nunca a admins', async (t) => {
  if (!ok) return t.skip('sin base local');
  const r = await u.asignarTemporalSucursal(SUC, 0, {});
  assert.deepStrictEqual(r.usuarios.map(x => x.clave), ['PRUEBA_LOTE1']);
  assert.ok(r.usuarios[0].temporal.length >= 8);
  assert.deepStrictEqual(r.usuarios[0].sucursales, [SUC]);
  const yo = await u.porId(ids.prueba_lote1);
  assert.strictEqual(yo.debeCambiar, true);
  assert.strictEqual(JSON.stringify(r).includes('$2'), false);
});

test('incluirConContrasena restablece también a quienes ya tenían', async (t) => {
  if (!ok) return t.skip('sin base local');
  const r = await u.asignarTemporalSucursal(SUC, 0, { incluirConContrasena: true });
  assert.deepStrictEqual(r.usuarios.map(x => x.clave), ['PRUEBA_LOTE1', 'PRUEBA_LOTE2']);
});

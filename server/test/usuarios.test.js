// Estas pruebas usan contraseñas locales; Sistema Web se prueba en sistemaWeb.test.js.
process.env.AUTH_SISTEMAWEB = 'off';
const { test, after, before } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const u = require('../auth/usuarios');
const s = require('../auth/sesiones');
const { migrar } = require('../scripts/migrar');

let ok = true, id;
before(async () => {
  try {
    await migrar({ log: () => {} });
    await db.escribirLocal("DELETE FROM sn_usuario WHERE clave = 'PRUEBA_LOGIN'");
    const r = await u.crearUsuario({ clave: 'prueba_login', nombre: 'Prueba', apellidos: 'Login', rol: 'asesor', sucursales: [{ sucursalId: 3, clavePiso: 28 }] }, 0);
    id = r.usuario.id;
  } catch (e) { ok = false; }
});
after(async () => {
  if (ok) {
    await db.escribirLocal('DELETE FROM sn_usuario_sucursal WHERE usuario_id = ?', [id]);
    await db.escribirLocal('DELETE FROM sn_sesion WHERE usuario_id = ?', [id]);
    await db.escribirLocal('DELETE FROM sn_bitacora_acceso WHERE usuario_id = ? OR clave = ?', [id, 'PRUEBA_LOGIN']);
    await db.escribirLocal('DELETE FROM sn_usuario WHERE id = ?', [id]);
  }
  await db.cerrar();
});

test('sin contraseña no entra', async (t) => {
  if (!ok) return t.skip('sin base local');
  const r = await u.iniciarSesion({ clave: 'PRUEBA_LOGIN', password: 'loquesea' });
  assert.strictEqual(r.estado, 401);
  assert.match(r.error, /temporal/);
});

test('temporal obliga a cambiarla y el hash nunca sale', async (t) => {
  if (!ok) return t.skip('sin base local');
  const { temporal } = await u.asignarTemporal(id, 0, {});
  const r = await u.iniciarSesion({ clave: 'prueba_login', password: temporal });
  assert.strictEqual(r.estado, 200);
  assert.strictEqual(r.usuario.debeCambiar, true);
  assert.strictEqual(JSON.stringify(r).includes('$2'), false);
  const c = await u.cambiarPassword(id, temporal, 'Nieto.2026', {});
  assert.strictEqual(c.estado, 200);
  assert.strictEqual((await u.porId(id)).debeCambiar, false);
});

test('5 intentos fallidos bloquean 15 minutos', async (t) => {
  if (!ok) return t.skip('sin base local');
  for (let i = 0; i < 5; i++) await u.iniciarSesion({ clave: 'PRUEBA_LOGIN', password: 'mala' });
  const r = await u.iniciarSesion({ clave: 'PRUEBA_LOGIN', password: 'Nieto.2026' });
  assert.strictEqual(r.estado, 423);
  await db.escribirLocal('UPDATE sn_usuario SET bloqueado_hasta = NULL, intentos_fallidos = 0 WHERE id = ?', [id]);
});

test('asignarTemporal cierra la sesión activa del usuario', async (t) => {
  if (!ok) return t.skip('sin base local');
  const { token } = await s.crear({ usuarioId: id, sucursalId: 3, ip: '1.1.1.1', agente: 'Prueba' });
  assert.strictEqual((await s.validar(token)).usuarioId, id);
  await u.asignarTemporal(id, 0, {});
  assert.deepStrictEqual(await s.validar(token), { motivo: 'reset_admin' });
});

test('un admin no puede desactivarse ni quitarse el rol a sí mismo', async (t) => {
  if (!ok) return t.skip('sin base local');
  const a = await u.actualizarUsuario(id, { activo: false }, id);
  assert.strictEqual(a.estado, 400);
  assert.match(a.errores.general, /propio usuario/);
  const b = await u.actualizarUsuario(id, { rol: 'gerente' }, id);
  assert.strictEqual(b.estado, 400);
  assert.match(b.errores.general, /rol de administrador/);
  assert.strictEqual((await u.porId(id)).activo, true);
  assert.strictEqual((await u.porId(id)).rol, 'asesor');
  // Otro administrador sí puede.
  assert.strictEqual((await u.actualizarUsuario(id, { rol: 'asesor' }, 0)).estado, 200);
});

test('activo se normaliza a booleano: "false", 0 y "0" desactivan; "true", 1 y "1" activan', async (t) => {
  if (!ok) return t.skip('sin base local');
  for (const [valor, esperado] of [['false', false], [0, false], ['0', false], ['true', true], [1, true], ['1', true], [false, false], [true, true]]) {
    const r = await u.actualizarUsuario(id, { activo: valor }, 0);
    assert.strictEqual(r.estado, 200);
    assert.strictEqual(r.usuario.activo, esperado, `activo=${JSON.stringify(valor)}`);
  }
});

// Estas pruebas usan contraseñas locales; Sistema Web se prueba en sistemaWeb.test.js.
process.env.AUTH_SISTEMAWEB = 'off';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const { migrar } = require('../scripts/migrar');
const u = require('../auth/usuarios');

let ok = true, server, base, uid, temporal;
before(async () => {
  try {
    await migrar({ log: () => {} });
    await db.escribirLocal("DELETE FROM sn_usuario WHERE clave = 'PRUEBA_HTTP'");
    uid = (await u.crearUsuario({ clave: 'PRUEBA_HTTP', nombre: 'Prueba', rol: 'asesor', sucursales: [{ sucursalId: 3, clavePiso: 28 }] }, 0)).usuario.id;
    temporal = (await u.asignarTemporal(uid, 0, {})).temporal;
  } catch { ok = false; }
  const { app } = require('../index');
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  if (ok) for (const t of ['sn_sesion', 'sn_usuario_sucursal']) await db.escribirLocal(`DELETE FROM ${t} WHERE usuario_id = ?`, [uid]);
  if (ok) await db.escribirLocal('DELETE FROM sn_usuario WHERE id = ?', [uid]);
  await db.cerrar();
});

const H = { 'Content-Type': 'application/json', 'X-Stock-Nieto': '1' };
const login = (password) => fetch(`${base}/api/auth/login`, { method: 'POST', headers: H, body: JSON.stringify({ clave: 'PRUEBA_HTTP', password }) });
const cookieDe = (r) => (r.headers.get('set-cookie') || '').split(';')[0];

test('Inventario es público y el cotizador no', async () => {
  assert.strictEqual((await fetch(`${base}/api/catalogos`)).status === 401, false);
  const r = await fetch(`${base}/api/cotizaciones`);
  assert.strictEqual(r.status, 401);
  assert.strictEqual((await r.json()).motivo, 'sin_sesion');
});

test('sin encabezado X-Stock-Nieto se rechaza', async () => {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.strictEqual(r.status, 403);
});

test('login con temporal, cambio obligatorio y sesión única', async (t) => {
  if (!ok) return t.skip('sin base local');
  const r1 = await login(temporal);
  assert.strictEqual(r1.status, 200);
  const c1 = cookieDe(r1);
  assert.match(r1.headers.get('set-cookie'), /HttpOnly/);
  const bloqueada = await fetch(`${base}/api/cotizaciones`, { headers: { Cookie: c1 } });
  assert.strictEqual(bloqueada.status, 403);
  assert.strictEqual((await bloqueada.json()).motivo, 'cambiar_password');
  const cp = await fetch(`${base}/api/auth/password`, { method: 'POST', headers: { ...H, Cookie: c1 }, body: JSON.stringify({ actual: temporal, nueva: 'Nieto.2026' }) });
  assert.strictEqual(cp.status, 200);
  assert.strictEqual((await fetch(`${base}/api/cotizaciones`, { headers: { Cookie: c1 } })).status, 200);
  const c2 = cookieDe(await login('Nieto.2026'));
  const viejo = await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c1 } });
  assert.strictEqual(viejo.status, 401);
  assert.strictEqual((await viejo.json()).motivo, 'otra_sesion');
  assert.strictEqual((await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c2 } })).status, 200);
});

test('un asesor no administra usuarios', async (t) => {
  if (!ok) return t.skip('sin base local');
  const c = cookieDe(await login('Nieto.2026'));
  assert.strictEqual((await fetch(`${base}/api/usuarios`, { headers: { Cookie: c } })).status, 403);
});

// Segundo usuario de prueba (gerente de Celaya) con contraseña ya definida; se borra al terminar.
async function conGerente(fn) {
  const cl = 'PRUEBA_HTTP2';
  const borrar = async (id) => {
    for (const tb of ['sn_sesion', 'sn_usuario_sucursal']) await db.escribirLocal(`DELETE FROM ${tb} WHERE usuario_id = ?`, [id]);
    await db.escribirLocal('DELETE FROM sn_bitacora_acceso WHERE usuario_id = ? OR clave = ?', [id, cl]);
    await db.escribirLocal('DELETE FROM sn_usuario WHERE id = ?', [id]);
  };
  const viejo = await db.escribirLocal('SELECT id FROM sn_usuario WHERE clave = ?', [cl]);
  for (const v of viejo) await borrar(v.id);
  const id = (await u.crearUsuario({ clave: cl, nombre: 'Gerente', rol: 'gerente', sucursales: [{ sucursalId: 3, clavePiso: 29 }] }, 0)).usuario.id;
  try {
    const { temporal: tmp } = await u.asignarTemporal(id, 0, {});
    await u.cambiarPassword(id, tmp, 'Gerente.2026', {});
    await fn({ id, entrar: (cookie) => fetch(`${base}/api/auth/login`, { method: 'POST', headers: { ...H, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ clave: cl, password: 'Gerente.2026' }) }) });
  } finally { await borrar(id); }
}

test('al entrar otro usuario se cierra la sesión que traía la petición', async (t) => {
  if (!ok) return t.skip('sin base local');
  const c = cookieDe(await login('Nieto.2026'));
  assert.strictEqual((await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c } })).status, 200);
  await conGerente(async ({ entrar }) => {
    const r = await entrar(c);
    assert.strictEqual(r.status, 200);
    const viejo = await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c } });
    assert.strictEqual(viejo.status, 401);
    assert.strictEqual((await viejo.json()).motivo, 'logout');
  });
});

test('si le quitan la sucursal a la sesión, vuelve a sucursalId 0', async (t) => {
  if (!ok) return t.skip('sin base local');
  const c = cookieDe(await login('Nieto.2026'));
  assert.strictEqual((await (await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c } })).json()).sucursalId, 3);
  await db.escribirLocal('UPDATE sn_sesion SET sucursal_id = 7 WHERE usuario_id = ? AND activa = 1', [uid]);   // sucursal que ya no tiene asignada
  assert.strictEqual((await (await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c } })).json()).sucursalId, 0);
});

test('el gerente ve cotizaciones ajenas pero no las envía por correo', async (t) => {
  if (!ok) return t.skip('sin base local');
  const cot = require('../cotizaciones');
  const dueno = { usuario: { id: uid, clave: 'PRUEBA_HTTP', nombreCompleto: 'Prueba', rol: 'asesor', sucursales: [{ sucursalId: 3, clavePiso: 28 }] }, sucursalId: 3 };
  let g;
  try { g = await cot.guardar({ categoria: 1, diasCredito: 0, fuente: 'mostrador', cliente: { clave: 0, nombre: 'PRUEBA AUTOMATICA', email: 'a@b.mx' }, partidas: [{ tipo: 'llanta', clave: 'BLT-758', cantidad: 1 }] }, dueno); }
  catch (e) { return t.skip('sin base: ' + e.message); }
  if (g.estado !== 201) return t.skip('no se pudo crear la cotización de prueba');
  const cid = g.cotizacion.id;
  try {
    await conGerente(async ({ entrar }) => {
      const c = cookieDe(await entrar());
      assert.strictEqual((await fetch(`${base}/api/cotizaciones/${cid}`, { headers: { Cookie: c } })).status, 200);   // la ve
      const r = await fetch(`${base}/api/cotizaciones/${cid}/correo`, { method: 'POST', headers: { ...H, Cookie: c }, body: JSON.stringify({ para: 'a@b.mx' }) });
      assert.strictEqual(r.status, 403);
      assert.match((await r.json()).error, /quien la hizo/);
    });
  } finally {
    await db.escribirLocal('DELETE FROM sn_cotizacion_detalle WHERE cotizacion_id = ?', [cid]);
    await db.escribirLocal('DELETE FROM sn_cotizacion WHERE id = ?', [cid]);
  }
});

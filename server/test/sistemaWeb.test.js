process.env.AUTH_SISTEMAWEB = 'on';
const { test, after, before } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const sistemaWeb = require('../auth/sistemaWeb');
const u = require('../auth/usuarios');
const { migrar } = require('../scripts/migrar');

// Respuestas simuladas: la prueba nunca llama al Sistema Web real.
const respuesta = (status, cuerpo) => async () => ({ status, ok: status >= 200 && status < 300, json: async () => cuerpo });
const RECHAZO = { Error: [{ ErrorCodigo: 401, ErrorDetallado: 'El usuario/contraseña son incorrectos', ErrorGeneral: 'Sin Acceso' }] };

test('validar: 200 sin Error es válido; 401 es rechazo; caída o 500 lanzan', async () => {
  assert.strictEqual(await sistemaWeb.validar('A', 'b', { fetch: respuesta(200, { Token: 'x' }) }), true);
  assert.strictEqual(await sistemaWeb.validar('A', 'b', { fetch: respuesta(401, RECHAZO) }), false);
  await assert.rejects(sistemaWeb.validar('A', 'b', { fetch: respuesta(500, null) }), /respondió 500/);
  await assert.rejects(sistemaWeb.validar('A', 'b', { fetch: async () => { throw new Error('http://x?Password=secreta'); } }),
    (e) => e.message === 'Sistema Web no responde');   // el error no filtra la URL con la contraseña
});

test('validar: usuario y contraseña van codificados en la URL', async () => {
  let url = '';
  await sistemaWeb.validar('JPÉREZ', 'a&b=c', { fetch: async (x) => { url = x; return respuesta(200, {})(); } });
  assert.match(url, /Usuario=JP%C3%89REZ&Password=a%26b%3Dc$/);
});

// Con base local: un asesor entra con Sistema Web y no hereda contraseña local.
let ok = true, id;
const original = sistemaWeb.validar;
before(async () => {
  try {
    await migrar({ log: () => {} });
    await db.escribirLocal("DELETE FROM sn_usuario WHERE clave = 'PRUEBA_SWEB'");
    // Sucursal 9998: la 9999 la usa temporalSucursal.test (corren en paralelo).
    id = (await u.crearUsuario({ clave: 'prueba_sweb', nombre: 'Prueba', rol: 'asesor', sucursales: [{ sucursalId: 9998 }] }, 0)).usuario.id;
  } catch (e) { ok = false; }
});
after(async () => {
  sistemaWeb.validar = original;
  if (ok) {
    for (const t of ['sn_sesion', 'sn_usuario_sucursal', 'sn_bitacora_acceso']) await db.escribirLocal(`DELETE FROM ${t} WHERE usuario_id = ?`, [id]);
    await db.escribirLocal('DELETE FROM sn_usuario WHERE id = ?', [id]);
  }
  await db.cerrar();
});

test('asesor: entra si Sistema Web acepta, 401 si rechaza, 503 si no responde; sin contraseña local', async (t) => {
  if (!ok) return t.skip('sin base local');
  sistemaWeb.validar = async (cl, p) => p === 'buena';
  const r = await u.iniciarSesion({ clave: 'prueba_sweb', password: 'buena' });
  assert.strictEqual(r.estado, 200);
  assert.strictEqual(r.usuario.credencialSistemaWeb, true);
  assert.strictEqual(r.usuario.debeCambiar, false);
  assert.strictEqual((await u.iniciarSesion({ clave: 'prueba_sweb', password: 'mala' })).estado, 401);
  sistemaWeb.validar = async () => { throw new Error('Sistema Web no responde'); };
  assert.strictEqual((await u.iniciarSesion({ clave: 'prueba_sweb', password: 'buena' })).estado, 503);
  assert.strictEqual((await u.asignarTemporal(id, 0, {})).estado, 400);
  assert.strictEqual((await u.cambiarPassword(id, 'x', 'Nueva.2026', {})).estado, 400);
});

test('patio: la sucursal sale del nombre de la cuenta', () => {
  const l = [{ id: 1, clave: 'QRO', nombre: 'Querétaro' }, { id: 2, clave: 'CEL', nombre: 'Celaya' }, { id: 16, clave: 'BQRO', nombre: 'Bodega Querétaro' }];
  assert.strictEqual(u.sucursalDePatio('PATIOCEL', l).id, 2);
  assert.strictEqual(u.sucursalDePatio('PATIOQUERETARO', l).id, 1);
  assert.strictEqual(u.sucursalDePatio('PATIO_QRO', l).id, 1);
  assert.strictEqual(u.sucursalDePatio('PATIOCELAYA', l).id, 2);
  assert.strictEqual(u.sucursalDePatio('PATIOXYZ', l), null);
  assert.strictEqual(u.sucursalDePatio('CTOVAR', l), null);
});

test('asesor del ERP: sus sucursales por la clave; ambigua o ausente = []', async () => {
  const { sucursalesErpDe } = require('../auth/asesoresErp');
  const erp = { 3: [{ clave: 29, nombre: 'CRISTIAN TOVAR LOPEZ' }, { clave: 5, nombre: 'JUAN PEREZ' }], 4: [{ clave: 7, nombre: 'JOSE PEREZ' }] };
  const asesoresDe = async (id) => erp[id] || [];
  assert.deepStrictEqual(await sucursalesErpDe('CTOVAR', { asesoresDe, ids: [3, 4] }), [{ sucursalId: 3, clavePiso: 29 }]);
  assert.deepStrictEqual(await sucursalesErpDe('JPEREZ', { asesoresDe, ids: [3, 4] }), []);   // dos personas
  assert.deepStrictEqual(await sucursalesErpDe('NADIE', { asesoresDe, ids: [3, 4] }), []);
});

test('alta automática: patio entra y se crea; quien no es asesor ni patio no llega a Sistema Web', async (t) => {
  if (!ok) return t.skip('sin base local');
  const { sucursales } = require('../catalogos');
  const suc = (await sucursales())[0];
  const clave = 'PATIO' + suc.clave;
  const limpiar = async () => {
    for (const { id: x } of await db.escribirLocal('SELECT id FROM sn_usuario WHERE clave = ?', [clave])) {
      for (const tb of ['sn_sesion', 'sn_usuario_sucursal', 'sn_bitacora_acceso']) await db.escribirLocal(`DELETE FROM ${tb} WHERE usuario_id = ?`, [x]);
      await db.escribirLocal('DELETE FROM sn_usuario WHERE id = ?', [x]);
    }
    await db.escribirLocal("DELETE FROM sn_bitacora_acceso WHERE clave IN (?, 'PRUEBA_NOASESOR')", [clave]);
  };
  await limpiar();
  try {
    let llamadas = 0;
    sistemaWeb.validar = async (cl, p) => { llamadas++; return p === 'buena'; };
    assert.strictEqual((await u.iniciarSesion({ clave: 'prueba_noasesor', password: 'buena' })).estado, 401);
    assert.strictEqual(llamadas, 0);
    assert.strictEqual((await u.iniciarSesion({ clave, password: 'mala' })).estado, 401);
    assert.strictEqual((await db.escribirLocal('SELECT id FROM sn_usuario WHERE clave = ?', [clave])).length, 0);
    const r = await u.iniciarSesion({ clave: clave.toLowerCase(), password: 'buena' });
    assert.strictEqual(r.estado, 200);
    assert.strictEqual(r.usuario.rol, 'asesor');
    assert.deepStrictEqual(r.usuario.sucursales, [{ sucursalId: suc.id, clavePiso: null }]);
    assert.strictEqual(r.sucursalId, suc.id);
    assert.strictEqual((await u.iniciarSesion({ clave, password: 'buena' })).estado, 200);   // ya existe: entra normal
  } finally { await limpiar(); }
});

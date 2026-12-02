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
    id = (await u.crearUsuario({ clave: 'prueba_sweb', nombre: 'Prueba', rol: 'asesor', sucursales: [{ sucursalId: 9999 }] }, 0)).usuario.id;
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

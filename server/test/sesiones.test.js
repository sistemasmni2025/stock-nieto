const { test, after, before } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const s = require('../auth/sesiones');
const { migrar } = require('../scripts/migrar');

let ok = true;
const UID = 999001;
before(async () => { try { await migrar({ log: () => {} }); } catch { ok = false; } });
after(async () => { if (ok) await db.escribirLocal('DELETE FROM sn_sesion WHERE usuario_id = ?', [UID]); await db.cerrar(); });

test('una sola sesión activa: la segunda cierra la primera', async (t) => {
  if (!ok) return t.skip('sin base local');
  const a = await s.crear({ usuarioId: UID, sucursalId: 3, ip: '1.1.1.1', agente: 'A' });
  const v1 = await s.validar(a.token);
  assert.strictEqual(v1.usuarioId, UID);
  const b = await s.crear({ usuarioId: UID, sucursalId: 3, ip: '2.2.2.2', agente: 'B' });
  assert.strictEqual(b.reemplazada, true);
  assert.deepStrictEqual(await s.validar(a.token), { motivo: 'otra_sesion' });
  assert.strictEqual((await s.validar(b.token)).usuarioId, UID);
});

test('token desconocido o vacío', async (t) => {
  if (!ok) return t.skip('sin base local');
  assert.deepStrictEqual(await s.validar(''), { motivo: 'sin_sesion' });
  assert.deepStrictEqual(await s.validar('no-existe'), { motivo: 'sin_sesion' });
});

test('inactividad la cierra', async (t) => {
  if (!ok) return t.skip('sin base local');
  const a = await s.crear({ usuarioId: UID, sucursalId: 3 });
  await db.escribirLocal('UPDATE sn_sesion SET ultimo_uso = NOW() - INTERVAL 31 MINUTE WHERE token_hash = ?', [s.hashToken(a.token)]);
  assert.deepStrictEqual(await s.validar(a.token), { motivo: 'expirada' });
});

test('logout', async (t) => {
  if (!ok) return t.skip('sin base local');
  const a = await s.crear({ usuarioId: UID, sucursalId: 3 });
  await s.cerrar(a.token);
  assert.deepStrictEqual(await s.validar(a.token), { motivo: 'logout' });
});

/**
 * Credenciales de Sistema Web (GeneXus): el asesor entra con el mismo usuario y
 * contraseña de Sistema Web. Stock Nieto no guarda esa contraseña; solo pregunta
 * a `Token/ObtenerToken` si es válida y descarta el token.
 *
 * Respuestas medidas (2026-12-02):
 *   401 {"Error":[{"ErrorCodigo":401,"ErrorDetallado":"El usuario/contraseña son incorrectos…"}]}
 *   200 sin "Error" = credenciales válidas.
 *
 * shortcut: el servicio recibe la contraseña en la URL y por http; solo la llama
 * este servidor (nunca el navegador) y la URL no se registra en ningún log. Cambiar
 * a POST/https en cuanto Sistema Web lo ofrezca.
 */
const config = require('../config');

const TIMEOUT_MS = 10000;

/** true = válidas, false = rechazadas; lanza si Sistema Web no responde o responde algo inesperado. */
async function validar(usuario, password, { fetch: f = globalThis.fetch } = {}) {
  const qs = new URLSearchParams({ Usuario: String(usuario || ''), Password: String(password || '') });
  let r;
  try {
    r = await f(`${config.SISTEMAWEB_URL}/rest/Token/ObtenerToken?${qs}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new Error('Sistema Web no responde');   // sin el mensaje original: podría incluir la URL
  }
  const cuerpo = await r.json().catch(() => null);
  if (r.status === 401 || (cuerpo && Array.isArray(cuerpo.Error) && cuerpo.Error.some(e => Number(e.ErrorCodigo) === 401))) return false;
  if (r.ok && cuerpo && !cuerpo.Error) return true;
  throw new Error(`Sistema Web respondió ${r.status}`);
}

module.exports = { validar };

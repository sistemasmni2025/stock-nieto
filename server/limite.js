/**
 * Límite de peticiones en memoria: `max` por `ventanaMin` minutos para cada llave (por defecto la IP).
 * shortcut: memoria de un solo proceso; si la app corre en varios procesos, mover el conteo a la base.
 */
const todas = [];
setInterval(() => {
  const ahora = Date.now();
  for (const m of todas) for (const [k, c] of m) if (c.hasta < ahora) m.delete(k);
}, 10 * 60000).unref();

function limitar({ max, ventanaMin, mensaje, llave = (req) => req.ip }) {
  const cubetas = new Map();
  todas.push(cubetas);
  return (req, res, next) => {
    const k = llave(req), ahora = Date.now();
    let c = cubetas.get(k);
    if (!c || c.hasta < ahora) cubetas.set(k, c = { n: 0, hasta: ahora + ventanaMin * 60000 });
    if (++c.n > max) {
      res.set('Retry-After', String(Math.ceil((c.hasta - ahora) / 1000)));
      return res.status(429).json({ error: mensaje || 'Demasiadas solicitudes. Espera unos minutos e intenta de nuevo.' });
    }
    next();
  };
}

module.exports = { limitar };

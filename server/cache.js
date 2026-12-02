/**
 * =============================================================================
 * MEMORIA CORTA — para no volver a preguntarle lo mismo a la base
 * =============================================================================
 * El buscador del catálogo repetía en CADA petición un montón de trabajo que
 * da siempre el mismo resultado: la lista de sucursales, las promociones
 * vigentes, los descuentos por categoría, el inventario Michelin y la propia
 * consulta pesada del catálogo. Con veinte asociados navegando, eso es la misma
 * pregunta veinte veces.
 *
 * Esto guarda la respuesta durante unos segundos y la reparte. No cambia NADA
 * del resultado: es la misma respuesta, sólo que no se vuelve a calcular.
 *
 * DOS DETALLES QUE IMPORTAN
 * -------------------------
 *  1) Si diez peticiones llegan a la vez y no hay nada guardado, sólo UNA va a
 *     la base; las otras nueve esperan esa misma respuesta. Sin esto, el primer
 *     minuto de la mañana dispara diez consultas pesadas idénticas.
 *
 *  2) Lo que se entrega es COMPARTIDO. Quien lo reciba NO debe modificarlo:
 *     si va a tocarlo (como el buscador, que le pega el precio de cada
 *     asociado), tiene que trabajar sobre una copia. Para eso está `copiaDe`.
 *
 * Se apaga con CACHE=off (todo vuelve a consultarse cada vez).
 */

const ACTIVO = String(process.env.CACHE || 'on').toLowerCase() !== 'off';

const guardado = new Map();   // clave -> { valor, expira }
const enCurso = new Map();    // clave -> promesa en vuelo

let aciertos = 0, fallos = 0;

/**
 * Devuelve lo guardado bajo `clave`, o lo produce y lo guarda.
 *
 * @param {string}   clave     identifica la consulta (incluye sus parámetros)
 * @param {number}   segundos  cuánto vale la respuesta antes de volver a pedirla
 * @param {function} producir  qué hacer si no hay nada guardado (async)
 */
async function recordar(clave, segundos, producir) {
  if (!ACTIVO || !segundos) return producir();

  const ahora = Date.now();
  const previo = guardado.get(clave);
  if (previo && previo.expira > ahora) { aciertos++; return previo.valor; }

  // Ya hay alguien preguntando lo mismo: esperamos su respuesta.
  const enVuelo = enCurso.get(clave);
  if (enVuelo) { aciertos++; return enVuelo; }

  fallos++;
  const promesa = (async () => {
    const valor = await producir();
    guardado.set(clave, { valor, expira: Date.now() + segundos * 1000 });
    return valor;
  })();

  enCurso.set(clave, promesa);
  try { return await promesa; }
  finally { enCurso.delete(clave); }
}

/** Copia superficial de una lista de filas, para poder modificarla sin dañar lo guardado. */
const copiaDe = (filas) => filas.map(f => ({ ...f }));

/** Tira lo guardado. Sin argumento, todo; con texto, lo que empiece así. */
function olvidar(prefijo) {
  if (!prefijo) { guardado.clear(); return; }
  for (const k of guardado.keys()) if (k.startsWith(prefijo)) guardado.delete(k);
}

/** Para poder ver si está sirviendo de algo. */
const estado = () => ({
  activo: ACTIVO,
  guardadas: guardado.size,
  aciertos,
  fallos,
  provecho: aciertos + fallos ? Math.round(aciertos * 100 / (aciertos + fallos)) + '%' : '—'
});

// Barrido de lo ya vencido, para que el mapa no crezca sin fin.
setInterval(() => {
  const ahora = Date.now();
  for (const [k, v] of guardado) if (v.expira <= ahora) guardado.delete(k);
}, 60000).unref();

module.exports = { recordar, copiaDe, olvidar, estado, ACTIVO };

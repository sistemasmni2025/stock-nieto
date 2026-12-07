/**
 * Catálogo de servicios y paquetes con precio (sin IVA) por sucursal.
 * Sale de server/data/servicios.json, generado del Excel con scripts/servicios-desde-excel.py.
 * Precio 0 en la sucursal = no se ofrece ahí; 0 en todas = precio abierto (lo captura el asesor).
 */
const { servicios } = require('./data/servicios.json');

const abierto = (s) => Object.values(s.precios).every(p => !p);

/** Lo que se puede cotizar en la sucursal (clave de sucursal, p. ej. 'CEL'). */
function catalogo(sucursal) {
  return servicios
    .filter(s => s.precios[sucursal] > 0 || abierto(s))
    .map(({ precios, ...s }) => ({ ...s, precio: precios[sucursal] || 0, abierto: Object.values(precios).every(p => !p) }));
}

/** Precio de catálogo de una clave en la sucursal; null si no tiene (precio abierto o no está). */
function precioDe(clave, sucursal) {
  const s = servicios.find(x => x.clave === clave);
  return s && s.precios[sucursal] > 0 ? { precio: s.precios[sucursal], descripcion: s.descripcion } : null;
}

module.exports = { catalogo, precioDe };

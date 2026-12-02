/**
 * Catálogos de la pantalla: sucursales, categorías de cliente, crédito,
 * marcas y clases. Valores tomados del panel GeneXus ExistenciasGenerales
 * (combos leídos del HTML en vivo el 2026-10-13) y del esquema de la base.
 */
const { leer } = require('./db');
const cache = require('./cache');

// Columnas de sucursal del panel viejo (evento Start: contador 2-8, 10-18, 20, 21, 23).
// Se omiten 1 BGA, 9 LPM, 19 BJYA y 22 CMTY.
const SUCURSALES_PANEL = [2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 23];

// Evento Refresh: "Suc. sin actualización reciente" si TDiff(now - 1h, ult) > 1800 s,
// es decir, más de 90 minutos sin actualizar. 9 y 19 nunca se reportan.
const MIN_DESACTUALIZADA = 90;
function desactualizada(ultAct, ahora = new Date(), sucursalId) {
  if (sucursalId === 9 || sucursalId === 19) return false;
  if (!ultAct) return true;
  const t = new Date(String(ultAct).replace(' ', 'T'));
  if (Number.isNaN(t.getTime())) return true;
  return (ahora - t) / 60000 > MIN_DESACTUALIZADA;
}

// Combo vCATEGCVE del panel (id = categcve de categdes).
const CATEGORIAS = [
  [1, 'Piso'], [2, 'Flotillero'], [3, 'Transportista'], [4, 'Multimarcas'], [6, 'BIB+'],
  [7, 'Distribuidor mayorista'], [8, 'Empleado'], [9, 'Premium plus flecha'], [10, 'Plan tu empresa'],
  [11, 'Filial'], [12, 'Premium'], [14, 'Premium plus'], [15, 'Oro'], [16, 'Plata'],
  [17, 'Distribuidor mayorista MRT'], [18, 'Grandes flotas MRT'], [19, 'Tyre plus'],
  [20, 'Licitaciones nivel 1'], [21, 'Licitaciones nivel 2'], [22, 'Licitaciones nivel 3'],
  [23, 'Cliente minería'], [24, 'E-commerce'], [25, 'Remolquero'],
].map(([id, nombre]) => ({ id, nombre }));

const CREDITOS = [0, 15, 30, 45, 60].map(d => ({ id: d, nombre: d === 0 ? 'Contado' : `${d} días` }));

// Clases (almgru.gruclas). "Todas" no filtra, como el panel viejo.
const CLASES = [
  { id: 'auto', nombre: 'Auto', icono: 'car', gruclas: ['A'] },
  { id: 'camion', nombre: 'Camión', icono: 'truck', gruclas: ['C'] },
  { id: 'agricola', nombre: 'Agrícola', icono: 'tractor', gruclas: ['G'], conCodigo: true },
  { id: 'industrial', nombre: 'Industrial', icono: 'forklift', gruclas: ['D'] },
  { id: 'muevetierra', nombre: 'Muevetierra', icono: 'construction', gruclas: ['M'], conCodigo: true },
  { id: 'moto', nombre: 'Moto', icono: 'bike', gruclas: ['E'] },
  { id: 'camaras', nombre: 'Cámaras', icono: 'circle-dot', gruclas: ['B'] },
  // Accesorios (gruclas L): solo para el buscador del cotizador, no sale en el filtro de clases del panel.
  { id: 'accesorios', nombre: 'Accesorios', icono: 'wrench', gruclas: ['L'], oculta: true },
];
// Renovado/vitalizado: solo aparece con el interruptor "Renovado".
const GRUCLAS_RENOVADO = 'R';
// Conditions del grid: únicas clases que muestra el panel (sin cascos 'P').
const CLASES_PANEL = ['A', 'C', 'M', 'D', 'G', 'E', 'B', 'O', 'L', 'I', 'R'];

// Combo "Código" (almcodtra) del panel para Agrícola y Muevetierra.
async function codigosTraccion() {
  return cache.recordar('codtra', 600, async () => {
    const m = {};
    for (const c of CLASES.filter(x => x.conCodigo)) {
      const filas = await leer(
        `SELECT DISTINCT TRIM(a.almcodtra) AS cod FROM almcat a JOIN almgru g ON g.grucve = a.grucve
         WHERE TRIM(g.gruclas) IN (${c.gruclas.map(() => '?').join(',')}) AND TRIM(IFNULL(a.almcodtra,'')) <> ''
           AND TRIM(IFNULL(a.almstat,'')) <> 'I' ORDER BY cod`, c.gruclas);
      m[c.id] = filas.map(f => f.cod);
    }
    return m;
  });
}

// Marcas: sub 'Filtros' del panel GeneXus. Cada marca es la lista exacta de
// grupos (almgru.grucve) de sus casillas AUTO/CAM y CAMIÓN juntas.
const GRUPOS = (ids) => `TRIM(a.grucve) IN (${ids.map(g => `'${g}'`).join(',')})`;
const MARCAS = [
  { id: 'michelin', nombre: 'Michelin', grupos: ['09', '10', '11', '22', '75', 'M7', 'M8', '17', '36', '56', 'VT', 'XP'] },
  { id: 'bfgoodrich', nombre: 'BFGoodrich', grupos: ['08', '18', '21', '61', '16'] },
  { id: 'uniroyal', nombre: 'Uniroyal', grupos: ['12', '19', '23', 'U1', '15', '37', '48', 'VR'] },
  { id: 'mto', nombre: 'BFGoodrich / Uniroyal MTO', grupos: ['07', '20', '45', '46', '57'] },
  { id: 'bridgestone', nombre: 'Bridgestone', grupos: ['BS'] },
  { id: 'firestone', nombre: 'Firestone', grupos: ['FS'] },
  { id: 'continental', nombre: 'Continental', grupos: ['CT', 'CN'] },
  { id: 'toyo', nombre: 'Toyo', grupos: ['TY'] },
  { id: 'rovelo', nombre: 'Rovelo', grupos: ['RO', 'RV'] },
  { id: 'fronway', nombre: 'Fronway', grupos: ['FW'] },
  { id: 'lanvigator', nombre: 'Lanvigator', grupos: ['LV'] },
  { id: 'otras', nombre: 'Otras marcas', grupos: ['26', '53', '60', '64', '66', '67', '68', '69', 'CP', '72', 'GC', 'HN', 'LS', 'A1', 'A2',
    'FR', 'HB', 'SL', 'C2', 'C1', '52', '59', '70', 'GT', 'N1', 'NP', 'RM', 'SC', 'TP', 'VL', 'DC', 'CG', 'WL'] },
].map(m => ({ ...m, sql: GRUPOS(m.grupos) }));

// Nombre bonito de la marca de un artículo para la pantalla.
const NOMBRE_GRUMAR = {
  MI: 'Michelin', BF: 'BFGoodrich', UN: 'Uniroyal', CT: 'Continental', GY: 'Goodyear', HN: 'Hankook',
  TY: 'Toyo', RO: 'Rovelo', FW: 'Fronway', SL: 'Sailun', LS: 'Landsail', TI: 'Tigar', BK: 'Blackstone',
  MO: 'Momo', AS: 'Asociadas', VI: 'Vitalizado',
};
function nombreMarca(grumar, grunom) {
  const c = String(grumar || '').trim();
  if (NOMBRE_GRUMAR[c]) return NOMBRE_GRUMAR[c];
  const n = String(grunom || '').toUpperCase();
  for (const m of ['BRIDGESTONE', 'FIRESTONE', 'LANVIGATOR', 'GOODYEAR', 'ALLIANCE', 'TRELLEBORG', 'CAMSO', 'TITAN', 'GALAXI', 'SOLIDEAL', 'PRAXIS', 'LEVORIN'])
    if (n.includes(m)) return m.charAt(0) + m.slice(1).toLowerCase();
  return '';
}

// La base guarda los nombres en mayúsculas y sin acentos.
const NOMBRES_SUCURSAL = {
  QRO: 'Querétaro', CEL: 'Celaya', SLP: 'San Luis Potosí', AGS: 'Aguascalientes', LEO: 'León', IRA: 'Irapuato',
  REN: 'Renovado', GDL: 'Guadalajara', SIL: 'Silao', IRC: 'Irapuato Centro', LIC: 'Licitaciones', BCE: 'Bodega Celaya',
  TLA: 'Tlalnepantla', WEB: 'Web', ALT: 'Altamira', BQRO: 'Bodega Querétaro', VIGA: 'La Viga', BALT: 'Bodega Altamira',
  SJR: 'San Juan del Río', BGA: 'Bodega Autotanques Virtual', CMTY: 'Contenedor Monterrey',
};
const tituloNombre = (s) => String(s || '').trim().toLowerCase().replace(/(^|\s)\S/g, (x) => x.toUpperCase());

async function sucursales() {
  return cache.recordar('sucursales', 60, async () => {
    const filas = await leer(
      `SELECT SucursalId, TRIM(SucursalAbreviacion) AS clave, TRIM(SucursalNombre) AS nombre,
              SucursalUltActualizacion AS ultAct
       FROM sucursal WHERE SucursalId IN (${SUCURSALES_PANEL.join(',')}) ORDER BY SucursalId`);
    return filas.map(f => ({ id: f.SucursalId, clave: f.clave, nombre: NOMBRES_SUCURSAL[f.clave] || tituloNombre(f.nombre), ultAct: f.ultAct }));
  });
}

// Evento Refresh: revisa TODAS las sucursales (no solo las columnas del panel),
// menos 9 y 19, y las lista en "Suc. sin actualización reciente".
async function sinActualizar(ahora = new Date()) {
  const filas = await cache.recordar('sucursalesTodas', 60, () => leer(
    'SELECT SucursalId, TRIM(SucursalAbreviacion) AS clave, TRIM(SucursalNombre) AS nombre, SucursalUltActualizacion AS ultAct FROM sucursal ORDER BY SucursalId'));
  return filas.filter(f => desactualizada(f.ultAct, ahora, f.SucursalId))
    .map(f => ({ clave: f.clave, nombre: NOMBRES_SUCURSAL[f.clave] || tituloNombre(f.nombre), ultAct: f.ultAct }));
}

async function obtenerCatalogos() {
  const ahora = new Date();
  const suc = (await sucursales()).map(s => ({ ...s, desactualizada: desactualizada(s.ultAct, ahora, s.id) }));
  const ultima = suc.map(s => s.ultAct).filter(Boolean).sort().pop() || null;
  return {
    sucursales: suc,
    categorias: CATEGORIAS,
    creditos: CREDITOS,
    marcas: MARCAS.map(({ id, nombre }) => ({ id, nombre })),
    clases: CLASES.filter(c => !c.oculta).map(({ id, nombre, icono, conCodigo }) => ({ id, nombre, icono, conCodigo: !!conCodigo })),
    codigos: await codigosTraccion(),
    sinActualizar: await sinActualizar(ahora),
    ultimaActualizacion: ultima,
  };
}

module.exports = {
  SUCURSALES_PANEL, CATEGORIAS, CREDITOS, CLASES, CLASES_PANEL, MARCAS, GRUCLAS_RENOVADO,
  desactualizada, sucursales, sinActualizar, obtenerCatalogos, nombreMarca, tituloNombre, NOMBRES_SUCURSAL,
};

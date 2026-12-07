/**
 * Usuarios a partir de los asesores de piso del ERP de cada sucursal (aclientesos Tp A, solo lectura).
 * La clave de entrada sigue la convención de la app de servicio: inicial del nombre + apellido paterno
 * (Alfonso Aguila -> AAGUILA). Sin contraseñas: el admin asigna una temporal desde Usuarios.
 */
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
const titulo = (s) => String(s || '').toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase());

// Segundos nombres frecuentes: separan "MARTHA ALICIA HERNANDEZ" (nombre compuesto + un apellido)
// de "JUAN CAMPANUR SANCHEZ" (nombre + dos apellidos).
const SEGUNDOS = new Set(['ALICIA', 'JOSE', 'LUIS', 'ALEJANDRA', 'ALEJANDRO', 'JESUS', 'ANGEL', 'MONTSERRAT', 'LIZBETTE',
  'ALBERTO', 'HUMBERTO', 'CAROLINA', 'CELIA', 'GUADALUPE', 'FERNANDA', 'ANTONIO', 'MANUEL', 'CARMEN', 'ELENA', 'ISABEL',
  'EDUARDO', 'FRANCISCO', 'JAVIER', 'MIGUEL', 'DANIEL', 'ENRIQUE', 'IVAN', 'ARTURO', 'ESTEFANIA', 'GABRIELA', 'PATRICIA']);
const PARTICULAS = new Set(['DE', 'DEL', 'LA', 'LAS', 'LOS', 'Y']);

/** "SERGIO LUIS AGUILAR SEGURA" -> { nombres: ['SERGIO','LUIS'], paterno: 'AGUILAR', materno: 'SEGURA' } */
// Conserva acentos y eñes del ERP (para mostrar); la comparación y la clave usan la forma normalizada.
function partirNombre(completo) {
  const t = String(completo || '').toUpperCase().split(/\s+/).filter(Boolean);
  let i = 1;
  while (i < t.length - 1 && SEGUNDOS.has(norm(t[i]))) i++;
  const nombres = t.slice(0, Math.max(i, 1));
  const resto = t.slice(nombres.length);
  // Apellidos compuestos ("DE LA CRUZ"): las partículas se pegan al apellido que sigue.
  const apellidos = [];
  for (let k = 0, pend = []; k < resto.length; k++) {
    if (PARTICULAS.has(norm(resto[k])) && k < resto.length - 1) { pend.push(resto[k]); continue; }
    apellidos.push([...pend, resto[k]].join(' ')); pend = [];
  }
  return { nombres, paterno: apellidos[0] || '', materno: apellidos.slice(1).join(' ') };
}

/**
 * asesores: [{ sucursalId, clave (apisocve), nombre }] de todas las sucursales.
 * Devuelve un usuario por persona (mismo nombre en varias sucursales = una persona con varias sucursales),
 * con clave única; si dos personas chocan, la segunda agrega la inicial del materno y luego un número.
 */
function armarUsuarios(asesores, ocupadas = new Set()) {
  const porPersona = new Map();
  for (const a of asesores) {
    const k = norm(a.nombre);
    if (!k) continue;
    if (!porPersona.has(k)) porPersona.set(k, { nombre: a.nombre, sucursales: [] });
    porPersona.get(k).sucursales.push({ sucursalId: a.sucursalId, clavePiso: a.clave });
  }
  const usadas = new Set([...ocupadas].map((c) => String(c).toUpperCase()));
  const res = [];
  for (const p of porPersona.values()) {
    const { nombres, paterno, materno } = partirNombre(p.nombre);
    const base = norm(nombres[0][0] + paterno).replace(/\s/g, '');
    let clave = base;
    if (usadas.has(clave) && materno) clave = base + norm(materno)[0];
    for (let n = 2; usadas.has(clave); n++) clave = base + n;
    usadas.add(clave);
    res.push({ clave, nombre: titulo(nombres.join(' ')), apellidos: titulo([paterno, materno].filter(Boolean).join(' ')),
      sucursales: p.sucursales, chocoCon: clave !== base ? base : null });
  }
  return res;
}

/**
 * Sucursales (con clave de piso) del asesor cuya clave de entrada es `clave`, según los asesores de piso del
 * ERP de todas las sucursales (solo lectura). [] si no aparece, si la clave es ambigua o si el ERP no responde.
 */
async function sucursalesErpDe(clave, { asesoresDe = require('../erp').asesoresPiso, ids = idsConErp() } = {}) {
  const listas = await Promise.all(ids.map((id) => asesoresDe(id).then((l) => l.map((a) => ({ sucursalId: id, ...a })), () => [])));
  const hits = armarUsuarios(listas.flat()).filter((u) => u.clave === clave || u.chocoCon === clave);
  return hits.length === 1 && hits[0].clave === clave ? hits[0].sucursales : [];
}

function idsConErp() {
  const config = require('../config');
  const hosts = JSON.parse(require('fs').readFileSync(config.WS_HOSTS_FILE, 'utf8')).sucursales || {};
  return Object.entries(hosts).filter(([, s]) => s.acategoriacliente).map(([id]) => Number(id));
}

module.exports = { partirNombre, armarUsuarios, sucursalesErpDe };

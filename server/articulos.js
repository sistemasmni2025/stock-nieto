/**
 * Consulta de artículos: búsqueda (Mostrador/Inventario) y detalle.
 *
 * Reglas del panel GeneXus ExistenciasGenerales (grdExistencias.Load):
 *  - Existencia por sucursal = almstock (físico; si es negativo se muestra 0).
 *  - En proceso  = almreservadoov + AlmReservadoPatio + AlmReservadoVirtual + AlmReservadoEviNoInv.
 *  - Por recibir = almpenrec.
 *  - Con filtro de existencia: se carga si hay stock o algo en proceso.
 *  - Sin filtro: no se cargan los de status 'I'.
 *  - Semáforo almdisponible: N normal, A en asignación, S sin abasto.
 *  - Remate (sub 'Validar Promocion'): artprom1.promprec de una promoción
 *    vigente que aplique a la categoría (artprom2), y su descuento en dólares
 *    (promddol).
 *  - Campaña (sub 'campana'): por grupo del artículo y categoría del cliente.
 *  - Inventario Michelin: solo marcas MI, UN y BF.
 *
 * Conditions del grid (fuente vigente): clases A C M D G E B O L I R (sin
 * cascos 'P' ni artículos sin clase), renovado R solo con el interruptor,
 * código de tracción (almcodtra) con Agrícola o Muevetierra, grupos de las
 * casillas de marca. Order: almorden ascendente.
 */
const fs = require('fs');
const path = require('path');
const { leer } = require('./db');
const { escape } = require('mysql2');
const cache = require('./cache');
const config = require('./config');
const { interpretar } = require('./busqueda');
const { precioPanel, cargarPromosActivas } = require('./precios');
const { SUCURSALES_PANEL, CLASES, CLASES_PANEL, MARCAS, GRUCLAS_RENOVADO, sucursales, nombreMarca } = require('./catalogos');

const LIMITE_BASE = 2500;   // como Nieto 360°: tope de filas antes de ordenar por precio
const SEG_CATALOGO = 30;

const num = (v) => Number(v) || 0;
const txt = (v) => String(v == null ? '' : v).trim();
const r2 = (n) => Math.round(num(n) * 100) / 100;

// --------------------------------------------------------------------------
// Datos de apoyo (cacheados)
// --------------------------------------------------------------------------

async function catMapDe(categ) {
  return cache.recordar('categdes:' + categ, 300, async () => {
    const filas = await leer('SELECT cgcve, cgdesc, cgdesc30, cgdesc45, cgdesc60 FROM categdes WHERE categcve = ?', [categ]);
    const m = {};
    filas.forEach(c => { m[txt(c.cgcve)] = c; });
    return m;
  });
}

const promosActivas = () => cache.recordar('promos', 300, cargarPromosActivas);

// Sub 'Validar Promocion' por clave para una categoría: { almcve: { precio, descdol } }.
// Recorre las promociones vigentes de la clave: toma promprec y promddol de cada
// una; el precio se anula si la promoción no es de la categoría (sub
// 'Categoria'); se detiene en la primera con precio. El descuento en dólares se
// queda con el de la última revisada aunque no sea de la categoría (así lo hace el panel).
async function rematesDe(categ) {
  return cache.recordar('remates:' + categ, 300, async () => {
    const filas = await leer(
      `SELECT TRIM(p1.almcve) AS almcve, p1.promprec, p1.promddol,
              EXISTS (SELECT 1 FROM artprom2 p2 WHERE p2.promnreg = p1.promnreg AND p2.categcve = ?) AS deCateg
       FROM artprom1 p1
       JOIN artprom p ON p.promnreg = p1.promnreg
       WHERE CURDATE() BETWEEN p.promd AND p.proma
       ORDER BY p1.almcve, p1.promnreg`, [categ]);
    const m = {};
    for (const f of filas) {
      const r = m[f.almcve] = m[f.almcve] || { precio: 0, descdol: 0, listo: false };
      if (r.listo) continue;
      r.precio = num(f.deCateg) ? num(f.promprec) : 0;
      r.descdol = num(f.promddol);
      if (r.precio > 0) r.listo = true;
    }
    return m;
  });
}

// Inventario Michelin (columnas BGA-M5 / BGA-M21 del panel viejo).
// Vive en otra base; si no está disponible no se cae la búsqueda.
async function michelin() {
  return cache.recordar('michInv', 300, async () => {
    const m = {};
    try {
      const filas = await leer(`SELECT pinvcve, pinvm05, pinvm21 FROM \`${config.MICH_SCHEMA}\`.productosinvmich`);
      filas.forEach(x => { m[txt(x.pinvcve)] = { m05: num(x.pinvm05), m21: num(x.pinvm21) }; });
      m.__disponible = true;
    } catch (e) {
      console.warn('[michelin] productosinvmich no disponible:', e.code || e.message);
      m.__disponible = false;
    }
    return m;
  });
}

// Sub 'campana' del panel: campañas vigentes de tipo 'G' (por grupo) ligadas
// al grupo del artículo; aplica si la campaña incluye la categoría del cliente.
// Como el panel, decide la última campaña recorrida del grupo.
// Resultado: { grucve: campaña | null } para la categoría.
async function campanasDe(categ) {
  return cache.recordar('campanas:' + categ, 300, async () => {
    const filas = await leer(
      `SELECT TRIM(g.CampanaGrupoCve) AS grucve, c.CampanaId AS id, TRIM(c.CampanaDescripcion) AS nombre,
              TRIM(c.CampanaRutaPDF) AS pdf,
              EXISTS (SELECT 1 FROM campanacampanacategorias k WHERE k.CampanaId = c.CampanaId AND k.CampanaCategoria = ?) AS deCateg
       FROM campanagrupo g JOIN campana c ON c.CampanaId = g.CampanaId
       WHERE TRIM(c.CampanaCateg) = 'G' AND CURDATE() BETWEEN c.CampanaFechaInicio AND c.CampanaFechaFin
       ORDER BY c.CampanaId, g.CampanaGrupoId`, [categ]);
    const m = {};
    filas.forEach(f => { m[f.grucve] = num(f.deCateg) ? { id: f.id, nombre: f.nombre, pdf: f.pdf || null } : null; });
    return m;
  });
}

// Botón "Exis Mich" del panel: solo marcas Michelin, Uniroyal y BFGoodrich.
const MARCAS_MICHELIN = ['MI', 'UN', 'BF'];

// Índice de fotos de llantas: { "BLT-758": ["BLT-758.jpg","BLT-758_02.jpg",…] }.
async function indiceImagenes() {
  return cache.recordar('imagenes', 600, async () => {
    const idx = {};
    try {
      for (const f of await fs.promises.readdir(config.TIRES_DIR)) {
        const m = f.match(/^(.+?)(?:_(\d{2}))?\.(png|jpe?g|webp)$/i);
        if (!m) continue;
        const k = m[1].toUpperCase();
        (idx[k] = idx[k] || []).push(f);
      }
      for (const k of Object.keys(idx)) idx[k].sort();
    } catch (e) { console.warn('[imagenes] carpeta no disponible:', e.message); }
    return idx;
  });
}

// Artículos que no son llanta: imagen genérica por tipo (misma regla que Nieto 360°, DataGrid.jsx).
// Mayúsculas sin acentos ("VÁLVULA" = "VALVULA").
const sinAcentos = (t) => txt(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
function imagenTipo(f) {
  const desc = sinAcentos(f.Descripcion);
  const d = desc + ' ' + sinAcentos(f.grunom);
  let tipo = null;
  // Primero lo más específico: "PARCHE PARA CAMARA" es parche y "TAPON P/VALVULA" va con válvulas.
  if (/PARCHE|PATCH/.test(desc)) tipo = 'parche';
  else if (/VALVULA|VALVE|TAPON|STEM /.test(desc)) tipo = 'valvula';
  else if (d.includes('ACEITE') || d.includes('LUBRICANTE') ||
    /LIMPIADOR|CEMENTO|SELLADOR|ADHESIVO|LIQUIDO|AFLOJATODO|AEROSOL|MAGIX|BUFFING|PINTURA|TRATAMIENTO|ALMOROL|SEALER|ARRANCADOR/.test(desc)) tipo = 'aceite';
  else if (d.includes('CAMARA') || d.includes('TUBO')) tipo = 'camara';
  else if (d.includes('PLOMO') || d.includes('CONTRAPESO') || d.includes('PESA')) tipo = 'plomo';
  else if (d.includes('BANDA') || d.includes('MULTI T') || txt(f.gruclas) === 'R') tipo = 'banda';
  else if (d.includes('CORBATA')) tipo = 'corbata';
  else if (d.includes('RIN ') || d.includes('RINES') || d.includes('RUEDA')) tipo = 'rin';
  else if (!(num(f.almancho) > 0 && num(f.almrin) > 0)) tipo = 'generico';   // sin medida: accesorio
  return tipo ? `img/productos/${tipo}.webp` : null;
}

function imagenesDe(idx, clave, mspn) {
  const lista = idx[txt(clave).toUpperCase()] || idx[txt(mspn).toUpperCase()] || [];
  return lista.map(f => 'img/llantas/' + encodeURIComponent(f));
}

// --------------------------------------------------------------------------
// Búsqueda
// --------------------------------------------------------------------------

function normalizarParams(p = {}) {
  const uno = (v) => (Array.isArray(v) ? v[0] : v);
  const bool = (v, d) => (v === undefined || v === '' ? d : ['1', 'true', 'si', 'on'].includes(String(uno(v)).toLowerCase()));
  const lista = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map(s => s.trim()).filter(Boolean);
  const limit = Math.min(Math.max(parseInt(uno(p.limit), 10) || 50, 1), 200);
  return {
    q: txt(uno(p.q)).slice(0, 80),
    clase: txt(uno(p.clase)),
    marcas: lista(p.marca),
    conExistencia: bool(p.conExistencia, true),
    renovado: bool(p.renovado, false),
    categ: parseInt(uno(p.categ), 10) || 1,
    cred: [0, 8, 15, 30, 45, 60, 90, 120].includes(parseInt(uno(p.cred), 10)) ? parseInt(uno(p.cred), 10) : 0,
    orden: ['cat', 'disp', 'pa', 'pd'].includes(uno(p.orden)) ? uno(p.orden) : 'cat',
    cod: txt(uno(p.cod)).slice(0, 30),
    limit,
    offset: Math.max(parseInt(uno(p.offset), 10) || 0, 0),
    claves: lista(p.claves).slice(0, 50),
    suc: txt(uno(p.suc)).toUpperCase().slice(0, 5),
    inactivos: p.inactivos === true,     // solo para Excel (no viene de la URL)
    excel: p.excel === true,
  };
}

// `fotos`: claves/MSPN con foto (llaves de indiceImagenes). Si viene, los artículos
// con foto van primero sin cambiar el orden dentro de cada grupo.
function armarConsulta(prm, fotos = []) {
  const ids = SUCURSALES_PANEL;
  const RES = 'IFNULL(s.almreservadoov,0) + IFNULL(s.AlmReservadoPatio,0) + IFNULL(s.AlmReservadoVirtual,0) + IFNULL(s.AlmReservadoEviNoInv,0)';
  const porSucursal = ids.map(id =>
    `MAX(CASE WHEN s.SucursalId = ${id} THEN GREATEST(IFNULL(s.almstock,0),0) ELSE 0 END) AS \`s${id}\`, ` +
    `MAX(CASE WHEN s.SucursalId = ${id} THEN IFNULL(s.almpenrec,0) ELSE 0 END) AS \`r${id}\`` +
    // Excel (ExportarTodoExcel): existencia = almstock + almpenrec si almExisTeorica > 0.
    (prm.excel ? `, MAX(CASE WHEN s.SucursalId = ${id} AND s.almExisTeorica > 0 THEN IFNULL(s.almstock,0) + IFNULL(s.almpenrec,0) ELSE 0 END) AS \`x${id}\`` +
      `, MAX(CASE WHEN s.SucursalId = ${id} THEN IFNULL(s.almreservadoov,0) ELSE 0 END) AS \`o${id}\`` +
      `, MAX(CASE WHEN s.SucursalId = ${id} THEN IFNULL(s.AlmReservadoPatio,0) + IFNULL(s.AlmReservadoVirtual,0) + IFNULL(s.AlmReservadoEviNoInv,0) ELSE 0 END) AS \`p${id}\`` : '')).join(',\n        ');

  let sql = `
      SELECT TRIM(a.almcve) AS Clave, TRIM(a.ALMNOM) AS Descripcion, TRIM(a.grucve) AS grucve,
        TRIM(g.grumar) AS grumar, TRIM(g.grunom) AS grunom, TRIM(g.gruclas) AS gruclas,
        TRIM(a.almstat) AS Status, TRIM(a.almnpart) AS NParte, a.almancho, TRIM(a.almserie) AS almserie, a.almrin,
        a.almplist AS PLista, a.almusd, a.almplusd, a.almpprem, TRIM(a.almiva) AS IVA_Flag,
        TRIM(a.almcodtra) AS almcodtra, TRIM(a.almdisponible) AS almdisponible, TRIM(a.almcvesus) AS almcvesus,
        a.ModeloId, a.almimagen,
        ${porSucursal},
        SUM(GREATEST(IFNULL(s.almstock,0),0)) AS _stock,
        SUM(${RES}) AS _proceso,
        SUM(IFNULL(s.almpenrec,0)) AS _recibir,
        SUM(IFNULL(s.almreservadoov,0)) AS _ov
      FROM almcat a
      LEFT JOIN almgru g ON g.grucve = a.grucve
      LEFT JOIN sucursalarticulo s ON s.almcve = a.almcve AND s.SucursalId IN (${ids.join(',')})
      WHERE 1=1`;
  const params = [];

  if (prm.claves.length) {
    sql += ` AND a.almcve IN (${prm.claves.map(() => '?').join(',')})`;
    params.push(...prm.claves);
  } else {
    const b = interpretar(prm.q);
    if (b.ancho) { sql += ' AND a.almancho = ?'; params.push(b.ancho); }
    if (b.serie) { sql += ' AND TRIM(a.almserie) = ?'; params.push(b.serie); }
    if (b.rin) { sql += ' AND a.almrin = ?'; params.push(b.rin); }
    if (b.texto) {
      const t = '%' + b.texto + '%';
      sql += ' AND (a.ALMNOM LIKE ? OR a.almcve LIKE ? OR a.almnpart LIKE ?)';
      params.push(t, t, t);
    }
    const clase = CLASES.find(c => c.id === prm.clase);
    if (clase) { sql += ` AND g.gruclas IN (${clase.gruclas.map(() => '?').join(',')})`; params.push(...clase.gruclas); }
    const marcas = MARCAS.filter(m => prm.marcas.includes(m.id));
    if (marcas.length) sql += ` AND (${marcas.map(m => m.sql).join(' OR ')})`;
    if (!prm.renovado) { sql += ' AND IFNULL(g.gruclas,\'\') <> ?'; params.push(GRUCLAS_RENOVADO); }
    // El Excel (ExportarTodoExcel) no tiene esta condición: ahí sí entran los cascos.
    if (!prm.excel) sql += ` AND TRIM(g.gruclas) IN (${CLASES_PANEL.map(c => `'${c}'`).join(',')})`;
    if (prm.cod && clase && clase.conCodigo) { sql += ' AND TRIM(a.almcodtra) = ?'; params.push(prm.cod); }
    if (!prm.conExistencia && !prm.inactivos) sql += " AND TRIM(IFNULL(a.almstat,'')) <> 'I'";
  }

  sql += ' GROUP BY a.almcve';
  if (prm.conExistencia && !prm.claves.length) sql += ' HAVING (_stock > 0 OR _proceso > 0)';
  // Literal escapado y no `?`: el resumen reutiliza `params` sin el ORDER BY.
  const lista = fotos.length ? fotos.map(f => escape(f)).join(',') : '';
  const conFoto = lista ? `(UPPER(TRIM(a.almcve)) IN (${lista}) OR UPPER(TRIM(a.almnpart)) IN (${lista})) DESC, ` : '';
  sql += prm.orden === 'cat'
    ? ` ORDER BY ${conFoto}a.almorden, a.almcve LIMIT ${LIMITE_BASE}`          // Order del grid: almorden
    : ` ORDER BY ${conFoto}(a.almstat = 'G') DESC, _stock DESC, a.almcve LIMIT ${LIMITE_BASE}`;
  return { sql, params };
}

async function armarArticulos(filas, prm) {
  const [suc, catMap, promos, remates, mich, campanas, idx] = await Promise.all([
    sucursales(), catMapDe(prm.categ), promosActivas(), rematesDe(prm.categ), michelin(), campanasDe(prm.categ), indiceImagenes(),
  ]);
  return filas.map(f => {
    const precio = precioPanel(f, { categ: prm.categ, dcred: prm.cred, conExistencia: prm.conExistencia, promos, catMap });
    const existencias = {}, porRecibirSuc = {};
    suc.forEach(s => { existencias[s.clave] = num(f['s' + s.id]); porRecibirSuc[s.clave] = num(f['r' + s.id]); });
    const rem = remates[f.Clave];
    const remate = rem && rem.precio > 0 ? r2(f.IVA_Flag === 'N' ? rem.precio : rem.precio * 1.16) : null;
    const michelinAplica = MARCAS_MICHELIN.includes(txt(f.grumar));
    const imgs = imagenesDe(idx, f.Clave, f.NParte);
    return {
      clave: f.Clave,
      descripcion: f.Descripcion,
      medida: { ancho: num(f.almancho), serie: f.almserie, rin: num(f.almrin) },
      marca: { codigo: f.grumar || '', nombre: nombreMarca(f.grumar, f.grunom) },
      grupo: { clave: f.grucve, nombre: f.grunom, clase: f.gruclas },
      mspn: f.NParte,
      status: f.Status,
      codTra: f.almcodtra || null,
      disponibilidad: ['N', 'A', 'S'].includes(f.almdisponible) ? f.almdisponible : null,
      imagen: imgs[0] || imagenTipo(f),
      imagenGenerica: !imgs.length,
      ficha: num(f.ModeloId) > 0,
      sustituto: f.almcvesus || null,
      existencias,
      totalRed: num(f._stock),
      enProceso: num(f._proceso),
      porRecibir: num(f._recibir),
      porRecibirSuc,
      reservadoOv: num(f._ov),
      michelin: mich.__disponible && michelinAplica ? (mich[f.Clave] || null) : null,
      michelinDisponible: !!mich.__disponible,
      michelinAplica,
      precio,
      remate,
      descDolares: rem && rem.descdol ? rem.descdol : 0,
      campana: campanas[txt(f.grucve)] || null,
      ...(prm.excel ? { excel: datosExcel(f, suc) } : {}),
    };
  });
}

// Columnas propias del Excel (ExportarTodoExcel).
function datosExcel(f, suc) {
  const x = {}, pend = {};
  let ov = 0, os = 0;
  suc.forEach(s => { x[s.clave] = num(f['x' + s.id]); pend[s.clave] = num(f['r' + s.id]); ov += num(f['o' + s.id]); os += num(f['p' + s.id]); });
  return { existencia: x, pendiente: pend, ov, os, plist: num(f.PLista), almpprem: num(f.almpprem), sinIva: txt(f.IVA_Flag).toUpperCase() === 'N' };
}

async function buscarArticulos(params) {
  const prm = normalizarParams(params);
  // Primero lo que tiene foto (pedido de Sistemas), solo en los órdenes que pagina la base.
  const fotos = prm.orden === 'cat' || prm.orden === 'disp' ? Object.keys(await indiceImagenes()) : [];
  const { sql, params: p } = armarConsulta(prm, fotos);
  const recordar = (k, fn) => cache.recordar(k + sql + JSON.stringify(p) + (k === 'pag:' ? prm.offset + ':' + prm.limit : ''), SEG_CATALOGO, fn);

  // Totales de toda la búsqueda (tarjetas de Inventario), no solo de la página.
  const base = sql.replace(/ ORDER BY [\s\S]*$/, '');
  const suc = (await sucursales()).find(s => s.clave === prm.suc);
  const resumen = async () => {
    const [t] = await recordar('res:' + (suc ? suc.id : ''), () => leer(
      `SELECT COUNT(*) AS n, SUM(_stock) AS stock, SUM(_proceso) AS proceso, SUM(_recibir) AS recibir
              ${suc ? `, SUM(\`s${suc.id}\`) AS mia` : ''} FROM (${base}) t`, p));
    return { articulos: num(t.n), piezasRed: num(t.stock), enProceso: num(t.proceso), porRecibir: num(t.recibir), piezasMiSucursal: num(t.mia) };
  };

  if (prm.orden === 'cat' || prm.orden === 'disp') {
    // Orden del catálogo o por existencia: se pagina en la base, sin tope.
    const pagina = sql.replace(`LIMIT ${LIMITE_BASE}`, `LIMIT ${prm.limit} OFFSET ${prm.offset}`);
    const [filas, res] = await Promise.all([recordar('pag:', () => leer(pagina, p)), resumen()]);
    const articulos = await armarArticulos(cache.copiaDe(filas), prm);
    return { articulos, total: res.articulos, resumen: res, truncado: false, offset: prm.offset, limit: prm.limit };
  }

  // Orden por precio: el precio se calcula aquí, así que se ordena en memoria (hasta 2,500).
  const filas = cache.copiaDe(await recordar('art:', () => leer(sql, p)));
  const arts = await armarArticulos(filas, prm);
  arts.sort((x, y) => (prm.orden === 'pa' ? 1 : -1) * (x.precio.pneto - y.precio.pneto));
  return { articulos: arts.slice(prm.offset, prm.offset + prm.limit), total: arts.length, resumen: await resumen(),
    truncado: filas.length >= LIMITE_BASE, offset: prm.offset, limit: prm.limit };
}

// Todos los artículos de una búsqueda, sin paginar (para Excel).
async function todosLosArticulos(params, opciones = {}) {
  const prm = normalizarParams({ ...params, limit: 200, ...opciones });
  const { sql, params: p } = armarConsulta(prm);
  const filas = await leer(sql.replace(`LIMIT ${LIMITE_BASE}`, 'LIMIT 50000'), p);
  return armarArticulos(filas, prm);
}

// --------------------------------------------------------------------------
// Detalle
// --------------------------------------------------------------------------

async function detalleArticulo(cve, params = {}) {
  const clave = txt(cve).toUpperCase().slice(0, 7);
  const prm = normalizarParams({ ...params, claves: clave });
  const { sql, params: p } = armarConsulta(prm);
  const [art] = await armarArticulos(await leer(sql, p), prm);
  if (!art) return null;

  const suc = await sucursales();
  const filas = await leer(
    `SELECT SucursalId, GREATEST(IFNULL(almstock,0),0) AS stock, IFNULL(almreservadoov,0) AS ov,
            IFNULL(AlmReservadoPatio,0) AS os, IFNULL(AlmReservadoVirtual,0) AS virt,
            IFNULL(AlmReservadoEviNoInv,0) AS evi, IFNULL(almpenrec,0) AS rec
     FROM sucursalarticulo WHERE almcve = ? AND SucursalId IN (${SUCURSALES_PANEL.join(',')})`, [clave]);
  const porId = Object.fromEntries(filas.map(f => [f.SucursalId, f]));
  art.reservas = suc.map(s => {
    const f = porId[s.id] || {};
    return { sucursal: s.clave, nombre: s.nombre, stock: num(f.stock), ov: num(f.ov), os: num(f.os),
      virtual: num(f.virt), evidencias: num(f.evi), recepcion: num(f.rec) };
  });

  const idx = await indiceImagenes();
  const g = await leer('SELECT TRIM(ModeloDoc) AS doc FROM modelo m JOIN almcat a ON a.ModeloId = m.ModeloId AND a.grucve = m.grucve WHERE a.almcve = ? LIMIT 1', [clave]);
  art.imagenes = imagenesDe(idx, art.clave, art.mspn);
  art.fichaDoc = g[0] && g[0].doc ? g[0].doc : null;
  art.ficha = !!art.fichaDoc;

  if (art.sustituto) {
    const prmS = normalizarParams({ ...params, claves: art.sustituto });
    const q = armarConsulta(prmS);
    const [s] = await armarArticulos(await leer(q.sql, q.params), prmS);
    art.sustitutoInfo = s || null;
  }
  return art;
}

module.exports = { buscarArticulos, todosLosArticulos, detalleArticulo, normalizarParams, armarConsulta, indiceImagenes, imagenTipo };

/**
 * Motor de precios del panel Existencias Generales.
 *
 * Port 1:1 del procedure GeneXus "CalcularPrecios" vigente (fuente entregada
 * el 2026-10-14, la que el panel llama con 9 parámetros: ..., &nc, &ncinf):
 *  - NC por clave (promdea) y por porcentaje de la promoción (pda) cuando la
 *    promoción es de nota de crédito (promnc).
 *  - Si la promoción es informativa (prominf = 1) esa NC va a &ncinf: se
 *    muestra pero NO se descuenta del precio.
 *  - Las promociones por grupo y las generales se ACUMULAN (&promda +=).
 *  - La línea `if &promnc and (...) &nc = &promda + &promdea` usa una variable
 *    que el procedure nunca asigna: siempre es falsa y no se porta.
 * Validado contra el panel en vivo el 2026-10-14 (11 artículos × 23 categorías
 * + días de crédito) y contra la versión anterior en todo el catálogo:
 * 1,182,960 combinaciones sin diferencia con las promociones vigentes.
 *
 * `precioPanel` agrega las reglas por status del evento grdExistencias.Load.
 */
const { leer } = require('./db');

// Sub 'descn': campo de categdes según los días de crédito.
function descPorCredito(cd, dcred) {
  if (!cd) return 0;
  const d = Number(dcred);
  if (d === 0 || d === 8 || d === 15) return Number(cd.cgdesc) || 0;
  if (d === 30) return Number(cd.cgdesc30) || 0;
  if (d === 45) return Number(cd.cgdesc45) || 0;
  if (d === 60 || d === 90 || d === 120) return Number(cd.cgdesc60) || 0;
  return 0;   // Do Case sin Otherwise: &desc se queda en 0
}

// Promociones vigentes con sus detalles, en el orden del For each de GeneXus
// (Order promd, proma): importa porque &promda se ASIGNA y gana la última.
async function cargarPromosActivas() {
  // CURDATE(): promd/proma son `date`; con NOW() el último día ya no entraría.
  const proms = await leer(
    `SELECT promnreg, promtipo, promstatus, promnc, prominf FROM artprom
     WHERE CURDATE() BETWEEN promd AND proma ORDER BY promd, proma, promnreg`);
  if (!proms.length) return [];
  const ids = proms.map(p => p.promnreg);
  const ph = ids.map(() => '?').join(',');
  const [a2, a7, a1, a3] = await Promise.all([
    leer(`SELECT promnreg, categcve, promda FROM artprom2 WHERE promnreg IN (${ph}) ORDER BY promnreg, categcve`, ids),
    leer(`SELECT promnreg, promrin, promdesc FROM artprom7 WHERE promnreg IN (${ph}) AND promrin > 0 ORDER BY promnreg, promrin`, ids),
    leer(`SELECT promnreg, TRIM(almcve) AS almcve, promdea FROM artprom1 WHERE promnreg IN (${ph}) ORDER BY promnreg, almcve`, ids),
    leer(`SELECT promnreg, TRIM(grucve) AS grucve FROM artprom3 WHERE promnreg IN (${ph}) ORDER BY promnreg, grucve`, ids),
  ]);
  const de = (arr, id) => arr.filter(x => String(x.promnreg) === String(id));
  return proms.map(p => ({ ...p, a2: de(a2, p.promnreg), a7: de(a7, p.promnreg), a1: de(a1, p.promnreg), a3: de(a3, p.promnreg) }));
}

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * CalcularPrecios (versión del panel). `prod`: almcve, grucve, almstat, almrin,
 * almiva, almplist, almusd, almplusd, almpprem y `descCat` (ya resuelto con
 * descPorCredito para la categoría y crédito).
 * Devuelve lo que muestra el panel: Desc. (des), Promo. (desa), % NC,
 * NC informativa (ncinf) y P. Venta.
 */
function calcularPreciosPanel(prod, categ, promos) {
  let base = Number(prod.almplist) || 0;
  if (Number(prod.almusd) === 1) base = Number(prod.almplusd) || 0;
  if (Number(categ) === 12 && prod.almpprem && Number(prod.almpprem) !== 0) base = Number(prod.almpprem);

  const clave = String(prod.almcve || '').trim();
  const grucve = String(prod.grucve || '').trim();
  const almrin = Number(prod.almrin) || 0;
  const desc = Number(prod.descCat) || 0;

  // Variables del procedure: &entra y &pda NO se reinician por promoción.
  let entra = 0, promda = 0, promdea = 0, nc = 0, ncinf = 0, promtipo = '', pda = 0;
  for (const P of promos) {
    let entprom = 0;
    const sigue = P.promstatus === 'T' || prod.almstat === P.promstatus;
    const promnc = !!Number(P.promnc);
    // iif(promnc, v, 0) a &nc, o a &ncinf si la promoción es informativa.
    const sumarNc = (v) => { if (!promnc) return; if (Number(P.prominf) === 1) ncinf += v; else nc += v; };
    if (sigue) {
      let bandera = false;
      for (const x2 of P.a2) {
        if (Number(x2.categcve) !== Number(categ)) continue;
        pda = Number(x2.promda) || 0;
        entprom = 1;
        for (const x7 of P.a7) {            // ya vienen con promrin > 0
          if (Number(x7.promrin) === almrin) { pda += Number(x7.promdesc) || 0; bandera = false; break; }
          bandera = true;
        }
      }
      if (bandera) pda = 0;
    }
    if (entprom !== 1) continue;

    const encclave = P.a1.length > 0;
    if (encclave) {
      for (const x1 of P.a1) {
        if (x1.almcve !== clave) continue;
        entra = 1;
        promda = promnc ? 0 : pda;
        sumarNc(pda);
        promdea += promnc ? 0 : Number(x1.promdea) || 0;
        sumarNc(Number(x1.promdea) || 0);
        promtipo = P.promtipo;
      }
      if (entra === 0) promda = 0;
    }
    const encgrupo = P.a3.length > 0;
    if (encgrupo) {
      for (const x3 of P.a3) {
        if (x3.grucve !== grucve) continue;
        promda += promnc ? 0 : pda;
        sumarNc(pda);
        entra = 1;
        promtipo = P.promtipo;
      }
      if (entra === 0) promda = 0;
    }
    if (!encclave && !encgrupo) { promda += promnc ? 0 : pda; sumarNc(pda); }
  }

  let precio, desa = 0;
  if (promda + promdea !== 0) {
    if (promtipo === 'A') {
      promda += promdea;
      precio = base - base * ((desc + promda) / 100);
    } else {
      precio = base - base * (desc / 100);
      if (promda > 0) precio = precio - precio * (promda / 100);
    }
    desa = promda;
  } else {
    precio = base - base * (desc / 100);
  }
  if (nc > 0) precio = precio - precio * (nc / 100);

  const iva = String(prod.almiva || '').trim().toUpperCase() === 'N' ? 0 : precio * 0.16;
  return { base: r2(base), descuento: desc, promocion: r2(desa), nc: r2(nc), ncinf: r2(ncinf), pventa: r2(precio), iva: r2(iva), pneto: r2(precio + iva) };
}

/**
 * Precio de una fila del panel, con las reglas de status de grdExistencias.Load:
 *  - F, G, T, R → CalcularPrecios (con y sin filtro de existencia).
 *  - Los demás → P. Venta = almplist sin descuentos ni promoción. El panel
 *    muestra como lista almplusd si es en dólares, o almpprem para Premium (12).
 *  - Sin filtro de existencia los 'I' no se cargan (lo filtra la consulta).
 */
function precioPanel(fila, { categ = 1, dcred = 0, conExistencia = true, promos = [], catMap = {} }) {
  const status = String(fila.Status == null ? '' : fila.Status).trim().toUpperCase();
  const conMotor = ['F', 'G', 'T', 'R'].includes(status);
  const sinIva = String(fila.IVA_Flag == null ? '' : fila.IVA_Flag).trim().toUpperCase() === 'N';
  const usd = Number(fila.almusd) === 1;

  if (!conMotor) {
    let lista = usd ? Number(fila.almplusd) || 0 : Number(fila.PLista) || 0;
    if (Number(categ) === 12 && fila.almpprem && Number(fila.almpprem) !== 0) lista = Number(fila.almpprem);
    const venta = r2(fila.PLista);
    const iva = sinIva ? 0 : r2(venta * 0.16);
    return { lista: r2(lista), descuento: 0, promocion: 0, nc: 0, ncinf: 0, pventa: venta, iva,
      pneto: r2(venta + iva), usd, forzadoALista: true };
  }
  const p = calcularPreciosPanel({
    almcve: fila.Clave, grucve: fila.grucve, almstat: status, almrin: fila.almrin,
    almiva: sinIva ? 'N' : 'S', almplist: fila.PLista, almusd: fila.almusd,
    almplusd: fila.almplusd, almpprem: fila.almpprem,
    descCat: descPorCredito(catMap[String(fila.grucve || '').trim()], dcred),
  }, categ, promos);
  return { lista: p.base, descuento: p.descuento, promocion: p.promocion, nc: p.nc, ncinf: p.ncinf,
    pventa: p.pventa, iva: p.iva, pneto: p.pneto, usd, forzadoALista: false };
}

module.exports = { descPorCredito, cargarPromosActivas, calcularPreciosPanel, precioPanel };

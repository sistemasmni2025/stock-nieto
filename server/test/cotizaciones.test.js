const { test, after } = require('node:test');
const assert = require('node:assert');
const cot = require('../cotizaciones');
const erp = require('../erp');
const { generarPdf } = require('../cotizacionPdf');
const db = require('../db');
const zlib = require('zlib');

after(() => db.cerrar());

const base = {
  categoria: 1, diasCredito: 0, fuente: 'mostrador',
  cliente: { clave: 0, nombre: 'PRUEBA AUTOMATICA' }, partidas: [{ tipo: 'llanta', clave: 'BLT-758', cantidad: 2 }],
};
const sesionAsesor = { usuario: { id: 999100, clave: 'PRUEBA_COT', nombreCompleto: 'Prueba Cotizador', rol: 'asesor', sucursales: [{ sucursalId: 2, clavePiso: 99 }] }, sucursalId: 2 };

async function oSaltar(t, fn) {
  try { return await fn(); } catch (e) {
    if (/ECONNREFUSED|ER_ACCESS|ETIMEDOUT|ENOTFOUND|ER_NO_SUCH_TABLE/.test(e.code || e.message)) { t.skip('sin base: ' + e.message); return null; }
    throw e;
  }
}

test('validación del encabezado', () => {
  const r = cot.validarEncabezado({ categoria: 99, diasCredito: 7, partidas: [] });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(Object.keys(r.errores).sort(), ['categoria', 'cliente', 'diasCredito', 'partidas']);
  assert.ok(cot.validarEncabezado({ ...base, partidas: [{ tipo: 'llanta', clave: 'BLT-758', cantidad: 0 }] }).errores.partidas);
  assert.strictEqual(cot.validarEncabezado(base).ok, true);
});

test('correo del ERP con varias direcciones o truncado', () => {
  const con = (email) => cot.validarEncabezado({ ...base, cliente: { clave: 0, nombre: 'X', email } });
  assert.strictEqual(con('angelica.chacon@gto.sagarpa.gob.mx,sgenerales@gto.').datos.cliente.email, 'angelica.chacon@gto.sagarpa.gob.mx');
  assert.strictEqual(con('mal;otro@dominio.com').datos.cliente.email, 'otro@dominio.com');
  assert.strictEqual(con('uno@x.com dos@y.com').datos.cliente.email, 'uno@x.com');
  assert.strictEqual(con('sgenerales@gto.,basura').datos.cliente.email, '');
  assert.ok(con('basura').errores.email);                       // una sola dirección mal escrita sí se rechaza
  assert.strictEqual(con('persona@correo.com').datos.cliente.email, 'persona@correo.com');
});

test('servicio libre: descripción, cantidad y precio sin IVA', () => {
  const ok = cot.validarEncabezado({ ...base, partidas: [{ tipo: 'servicio', descripcion: 'Balanceo', cantidad: 4, precio: 60 }] });
  assert.strictEqual(ok.ok, true);
  assert.deepStrictEqual(ok.datos.partidas[0], { tipo: 'servicio', descripcion: 'Balanceo', cantidad: 4, precio: 60 });
  assert.ok(cot.validarEncabezado({ ...base, partidas: [{ tipo: 'servicio', descripcion: '', cantidad: 1, precio: 60 }] }).errores.partidas);
  assert.ok(cot.validarEncabezado({ ...base, partidas: [{ tipo: 'servicio', descripcion: 'X', cantidad: 1, precio: 0 }] }).errores.partidas);
});

test('vehículo y kilometraje', () => {
  const r = cot.validarEncabezado({ ...base, vehiculo: { placas: 'gmt 6637', marca: 'VW', modelo: 'POINTER', anio: 2004 }, km: '84,488', observaciones: 'Económico 282' });
  assert.strictEqual(r.datos.vehiculo.placas, 'GMT6637');
  assert.strictEqual(r.datos.km, 84488);
  assert.strictEqual(r.datos.observaciones, 'Económico 282');
});

test('el ERP solo acepta servicios de consulta', () => {
  assert.throws(() => erp.urlDe(2, 'aoventa'), /no permitido/);
  assert.deepStrictEqual(Object.keys(erp.PERMITIDOS), ['acategoriacliente', 'aclientesos']);
});

test('calcula con el motor de precios y suma claves repetidas', async (t) => {
  const r = await oSaltar(t, () => cot.calcular({ ...base, sucursal: 'QRO', partidas: [{ tipo: 'llanta', clave: 'BLT-758', cantidad: 1 }, { tipo: 'llanta', clave: 'BLT-758', cantidad: 2 }] }));
  if (!r) return;
  assert.strictEqual(r.lineas.length, 1);
  assert.strictEqual(r.lineas[0].cantidad, 3);
  assert.strictEqual(r.lineas[0].precio.pneto, 3549.46);               // Piso, contado (validado contra GeneXus)
  assert.strictEqual(r.totales.total, Math.round(3549.46 * 3 * 100) / 100);
});

test('totales con servicio libre', async (t) => {
  const r = await oSaltar(t, () => cot.calcular({ ...base, sucursal: 'QRO', partidas: [{ tipo: 'servicio', descripcion: 'Alineación', cantidad: 1, precio: 400 }] }));
  if (!r) return;
  assert.deepStrictEqual(r.totales, { subtotal: 400, iva: 64, total: 464, piezas: 1 });
  assert.strictEqual(r.lineas[0].tipo, 'servicio');
});

test('permisos: asesor solo lo suyo, gerente su sucursal, admin todo', () => {
  const c = { usuarioId: 1, sucursalId: 2 };
  assert.strictEqual(cot.puedeVer(c, { usuario: { id: 1, rol: 'asesor', sucursales: [] } }), true);
  assert.strictEqual(cot.puedeVer(c, { usuario: { id: 5, rol: 'asesor', sucursales: [{ sucursalId: 2 }] } }), false);
  assert.strictEqual(cot.puedeVer(c, { usuario: { id: 5, rol: 'gerente', sucursales: [{ sucursalId: 2 }] } }), true);
  assert.strictEqual(cot.puedeVer(c, { usuario: { id: 5, rol: 'gerente', sucursales: [{ sucursalId: 3 }] } }), false);
  assert.strictEqual(cot.puedeVer(c, { usuario: { id: 9, rol: 'admin', sucursales: [] } }), true);
});

test('guarda, recalcula en servidor, lista y genera PDF (base local)', async (t) => {
  const g = await oSaltar(t, () => cot.guardar({ ...base,
    partidas: [{ tipo: 'llanta', clave: 'BLT-758', cantidad: 2, precio: 1 }, { tipo: 'servicio', descripcion: 'Balanceo', cantidad: 2, precio: 60 }],
    vehiculo: { placas: 'prb 123', marca: 'VW', modelo: 'POINTER', anio: 2004 }, km: 1000, observaciones: 'prueba' }, sesionAsesor));
  if (!g) return;
  assert.strictEqual(g.estado, 201);
  const c = g.cotizacion;
  const otroAsesor = { usuario: { id: 5, rol: 'asesor', sucursales: [] }, sucursalId: 2 };
  try {
    assert.match(c.folio, /^COT-QRO-\d{6}$/);
    assert.strictEqual(c.lineas[0].precio.pneto, 3549.46);                // ignora el precio que manda el navegador
    assert.strictEqual(c.lineas[0].tipo, 'llanta');
    assert.strictEqual(c.lineas[1].tipo, 'servicio');
    assert.strictEqual(c.auditoria.especiales, true);                    // servicio con precio libre: lo autoriza el gerente
    assert.strictEqual(c.usuarioId, 999100);
    assert.strictEqual(c.asesor.nombre, 'Prueba Cotizador');
    assert.strictEqual(c.sucursal, 'QRO');                                  // la de la sesión
    assert.strictEqual(c.vehiculo.placas, 'PRB123');
    assert.strictEqual(c.km, 1000);
    assert.ok(await cot.obtener(c.id, sesionAsesor));
    assert.strictEqual(await cot.obtener(c.id, otroAsesor), null);
    const lista = await cot.listar({}, sesionAsesor);
    assert.ok(lista.some(x => x.id === c.id));
    const ajena = await cot.listar({}, otroAsesor);
    assert.ok(!ajena.some(x => x.id === c.id));
    const pdf = await generarPdf(c);
    assert.strictEqual(pdf.slice(0, 4).toString(), '%PDF');
    assert.strictEqual((await cot.descartar(c.id, 'x', otroAsesor)).estado, 403);
    const d = await cot.descartar(c.id, 'cliente ya no la quiere', sesionAsesor);
    assert.strictEqual(d.cotizacion.estado, 'cancelada');
    assert.strictEqual(d.cotizacion.motivoCancelacion, 'cliente ya no la quiere');
    const otra = await cot.guardar({ ...base, id: c.id }, sesionAsesor);
    assert.strictEqual(otra.estado, 409);                                  // descartada ya no se modifica
  } finally {
    await db.escribirLocal('DELETE FROM sn_cotizacion_detalle WHERE cotizacion_id = ?', [c.id]);
    await db.escribirLocal('DELETE FROM sn_cotizacion WHERE id = ?', [c.id]);
  }
});

test('candado: condiciones distintas al ERP sin motivo se rechazan; autorizar solo gerente de la sucursal', async (t) => {
  // Mostrador = Piso contado; pedir Premium (12) sin motivo se rechaza.
  const r2 = await oSaltar(t, () => cot.guardar({ ...base, categoria: 12 }, sesionAsesor));
  if (!r2) return;
  assert.strictEqual(r2.estado, 400);
  assert.ok(r2.errores.condiciones);
  // Con motivo se guarda como condiciones especiales, no autorizada.
  const r3 = await cot.guardar({ ...base, categoria: 12, motivoCondiciones: 'prueba automatica' }, sesionAsesor);
  assert.strictEqual(r3.estado, 201);
  const id = r3.cotizacion.id;
  try {
    assert.strictEqual(r3.cotizacion.auditoria.especiales, true);
    assert.strictEqual(r3.cotizacion.auditoria.autorizada, false);
    assert.strictEqual(r3.cotizacion.auditoria.erpCategoria, 1);
    assert.strictEqual((await cot.autorizar(id, sesionAsesor)).estado, 403);
    const otraSuc = { usuario: { id: 7, clave: 'G2', rol: 'gerente', sucursales: [{ sucursalId: 3 }] }, sucursalId: 3 };
    assert.strictEqual((await cot.autorizar(id, otraSuc)).estado, 403);
    const gerente = { usuario: { id: 7, clave: 'G2', rol: 'gerente', sucursales: [{ sucursalId: 2 }] }, sucursalId: 2 };
    const a = await cot.autorizar(id, gerente);
    assert.strictEqual(a.estado, 200);
    assert.strictEqual(a.cotizacion.auditoria.autorizada, true);
    assert.strictEqual(a.cotizacion.auditoria.autorizo, 'G2');
  } finally {
    await db.escribirLocal('DELETE FROM sn_cotizacion_detalle WHERE cotizacion_id = ?', [id]);
    await db.escribirLocal('DELETE FROM sn_cotizacion WHERE id = ?', [id]);
  }
});

test('un admin que edita no cambia el dueño ni la sucursal de la cotización', async (t) => {
  const g = await oSaltar(t, () => cot.guardar(base, sesionAsesor));
  if (!g) return;
  const id = g.cotizacion.id;
  const admin = { usuario: { id: 999102, clave: 'ADMIN_COT', nombreCompleto: 'Admin Cotizador', rol: 'admin', sucursales: [{ sucursalId: 3, clavePiso: 7 }] }, sucursalId: 3 };
  try {
    const e = await cot.guardar({ ...base, id, notas: 'corregida por admin', partidas: [{ tipo: 'llanta', clave: 'BLT-758', cantidad: 4 }] }, admin);
    assert.strictEqual(e.estado, 200);
    assert.strictEqual(e.cotizacion.usuarioId, 999100);
    assert.strictEqual(e.cotizacion.sucursalId, 2);
    assert.strictEqual(e.cotizacion.sucursal, 'QRO');
    assert.strictEqual(e.cotizacion.folio, g.cotizacion.folio);
    assert.strictEqual(e.cotizacion.asesor.nombre, 'Prueba Cotizador');
    assert.strictEqual(e.cotizacion.asesor.clavePiso, 99);
    assert.strictEqual(e.cotizacion.registra, 'PRUEBA_COT');
    assert.strictEqual(e.cotizacion.notas, 'corregida por admin');
    assert.strictEqual(e.cotizacion.lineas[0].cantidad, 4);
    assert.ok(await cot.obtener(id, sesionAsesor));                       // el asesor la sigue viendo
    assert.ok((await cot.listar({}, sesionAsesor)).some(x => x.id === id));
  } finally {
    await db.escribirLocal('DELETE FROM sn_cotizacion_detalle WHERE cotizacion_id = ?', [id]);
    await db.escribirLocal('DELETE FROM sn_cotizacion WHERE id = ?', [id]);
  }
});

test('el tipo de las líneas sale del grupo del artículo, no del navegador', async (t) => {
  const r = await oSaltar(t, () => cot.calcular({ ...base, sucursal: 'QRO', partidas: [{ tipo: 'accesorio', clave: 'BLT-758', cantidad: 1 }] }));
  if (!r) return;
  assert.strictEqual(r.lineas[0].tipo, 'llanta');
});

test('un gerente no autoriza su propia cotización; el admin sí', async (t) => {
  const gerente = { usuario: { id: 999101, clave: 'GER_COT', nombreCompleto: 'Gerente Cotizador', rol: 'gerente', sucursales: [{ sucursalId: 2, clavePiso: 98 }] }, sucursalId: 2 };
  const g = await oSaltar(t, () => cot.guardar({ ...base, categoria: 12, motivoCondiciones: 'prueba automatica' }, gerente));
  if (!g) return;
  const id = g.cotizacion.id;
  try {
    const propia = await cot.autorizar(id, gerente);
    assert.strictEqual(propia.estado, 403);
    assert.match(propia.error, /propia/);
    const admin = { usuario: { id: 999102, clave: 'ADMIN_COT', rol: 'admin', sucursales: [] }, sucursalId: 2 };
    const a = await cot.autorizar(id, admin);
    assert.strictEqual(a.estado, 200);
    assert.strictEqual(a.cotizacion.auditoria.autorizada, true);
    await db.escribirLocal("UPDATE sn_cotizacion SET estado = 'vendida' WHERE id = ?", [id]);
    assert.strictEqual((await cot.autorizar(id, admin)).estado, 409);       // vendida ya no se autoriza
  } finally {
    await db.escribirLocal('DELETE FROM sn_cotizacion_detalle WHERE cotizacion_id = ?', [id]);
    await db.escribirLocal('DELETE FROM sn_cotizacion WHERE id = ?', [id]);
  }
});

// Texto del PDF: infla los streams y junta los fragmentos hex de cada TJ (PDFKit escribe WinAnsi = latin1 en hex).
function textoPdf(buf) {
  const s = buf.toString('latin1');
  let out = '';
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const ini = m.index + m[0].length;
    let cont;
    try { cont = zlib.inflateSync(buf.subarray(ini, s.indexOf('endstream', ini))).toString('latin1'); } catch { continue; }
    for (const tj of cont.matchAll(/\[(.*?)\]\s*TJ/g)) {
      out += [...tj[1].matchAll(/<([0-9a-f]*)>/gi)].map(h => Buffer.from(h[1], 'hex').toString('latin1')).join('') + '\n';
    }
  }
  return out;
}

const cotPdf = () => ({
  id: 7, folio: 'COT-CEL-000007', fecha: '2026-10-19 10:00:00', sucursal: 'CEL', registra: 'X', estado: 'guardada', notas: '',
  cliente: { clave: 28290, nombre: 'SAGARPA', rfc: 'SAG010711M59', email: '', telefono: '' }, categoria: 21, categoriaNombre: 'Licitaciones nivel 2',
  diasCredito: 30, fuente: 'erp', auditoria: { especiales: false }, asesor: { nombre: 'CHRISTIAN TOVAR RAMIREZ' },
  vehiculo: { placas: 'GMT6637', marca: 'VW', modelo: 'POINTER', anio: 2004, color: 'BLANCO' }, km: 84488, observaciones: 'Económico 282',
  totales: { subtotal: 400, iva: 64, total: 464, piezas: 1 },
  lineas: [{ tipo: 'servicio', clave: '', descripcion: 'ALINEACION', cantidad: 1, importe: 464,
    precio: { lista: 400, descuento: 0, promocion: 0, nc: 0, pventa: 400, iva: 64, pneto: 464 } }],
});
const extraPdf = { nombreSucursal: 'Celaya', asesor: { nombreCompleto: 'Christian Tovar Ramírez', puesto: 'Asesor de servicio', telefono: '(461) 612 9888', extension: '7111', celular: '461 118 3219', correo: 'christian.tovar@mni.com.mx' }, articulos: new Map() };

test('PDF con vehículo, servicio, firma del perfil y leyendas', async () => {
  const pdf = await generarPdf(cotPdf(), extraPdf);
  assert.ok(pdf.length > 2000);
  const t = textoPdf(pdf);
  for (const esperado of ['GMT6637', '84,488', 'Observaciones: Económico 282', 'ALINEACION', 'Garantía de 90 días', 'Precios sujetos a cambio sin previo aviso.',
    'Christian Tovar Ramírez', 'Asesor de servicio', 'Tel. (461) 612 9888 ext. 7111', 'Cel. 461 118 3219', 'christian.tovar@mni.com.mx']) {
    assert.ok(t.includes(esperado), `el PDF debe incluir "${esperado}"`);
  }
  assert.ok(!t.includes('undefined'));
});

test('PDF: vehículo sin placas no imprime "undefined"', async () => {
  const c = cotPdf(); c.vehiculo.placas = '';
  const t = textoPdf(await generarPdf(c, extraPdf));
  assert.ok(t.includes('VW POINTER 2004'));
  assert.ok(!t.includes('undefined') && !t.includes('placas'));
});

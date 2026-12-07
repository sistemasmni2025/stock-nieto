/**
 * PDF de la cotización (PDFKit).
 *
 * Estructura de una cotización formal de llantera: datos de empresa/sucursal,
 * folio, fecha y vigencia; cliente y condiciones de pago; partidas con foto,
 * medida, marca, disponibilidad, precio de lista, descuento y promoción en
 * columnas separadas; ahorro, subtotal, IVA, total e importe con letra;
 * condiciones comerciales y firmas de aceptación.
 */
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const PDFDocument = require('pdfkit');
const textos = require('./textos-cotizacion');
const config = require('./config');
const { importeConLetra } = require('./numeroALetras');

const LOGO = path.join(__dirname, '..', 'frontend', 'public', 'img', 'logo_nieto.png');
const PRODUCTOS = path.join(__dirname, '..', 'frontend', 'public', 'img', 'productos');
const AZUL = '#005C96', AZUL_OSC = '#003759', ROJO = '#E32323', TINTA = '#13202B', GRIS = '#5D6B78',
  LINEA = '#DDE3EA', FONDO = '#F3F5F8', TINTE = '#E6F0F7', VERDE = '#14874E', AMBAR = '#B5730F';

const dinero = (n) => '$' + (Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n) => `${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 })}%`;
const fecha = (d) => d.toLocaleDateString('es-MX', { day: '2-digit', month: 'long', year: 'numeric' });
const aFecha = (f) => new Date(String(f).replace(' ', 'T'));

// Separa "225/75R16 AGILIS 3" en medida y resto.
function partirDescripcion(d) {
  const m = String(d || '').match(/^(LT|P)?\s*[\d.]+(?:[X/][\d.]+)?\s*(?:Z?R|-|\/)\s*[\d.]+(?:\/C|LT|C)?/i);
  return m ? { medida: m[0].trim(), resto: d.slice(m[0].length).trim() } : { medida: '', resto: d };
}

const IMG_SERVICIO = 'img/productos/servicio-llaves.webp';

// Miniatura PNG de la foto (PDFKit no lee WebP). null si no hay.
async function miniatura(url) {
  try {
    if (!url) return null;
    const archivo = decodeURIComponent(path.basename(url.split('?')[0]));
    const origen = url.replace(/^\//, '').startsWith('img/productos/') ? path.join(PRODUCTOS, archivo) : path.join(config.TIRES_DIR, archivo);
    if (!fs.existsSync(origen)) return null;
    return await sharp(origen, { limitInputPixels: false }).resize(120, 120, { fit: 'contain', background: '#ffffff' }).flatten({ background: '#ffffff' }).png().toBuffer();
  } catch { return null; }
}

/**
 * @param c         cotización (cotizaciones.obtener)
 * @param extra     { nombreSucursal, asesor: {nombreCompleto, puesto, telefono, extension, celular, correo}, articulos: Map(clave → {marca, mspn, imagen, existenciaSucursal, existenciaRed}) }
 */
async function generarPdf(c, extra = {}) {
  const articulos = extra.articulos || new Map();
  // Los servicios no son artículos: llevan la imagen genérica de servicio.
  const fotos = new Map(await Promise.all(c.lineas.filter(l => l.tipo !== 'servicio').map(async l => [l.clave, await miniatura(articulos.get(l.clave)?.imagen)])));
  const fotoServicio = c.lineas.some(l => l.tipo === 'servicio') ? await miniatura(IMG_SERVICIO) : null;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margins: { top: 36, bottom: 40, left: 36, right: 36 }, bufferPages: true,
      info: { Title: `Cotización ${c.folio}`, Author: textos.empresa.nombre } });
    const partes = [];
    doc.on('data', (b) => partes.push(b));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);

    const X = 36, W = doc.page.width - 72, ABAJO = doc.page.height - 60;
    const emitida = aFecha(c.fecha);
    const vence = new Date(emitida.getTime() + textos.vigenciaDias * 864e5);
    const contactoSuc = textos.sucursales[c.sucursal] || {};

    // ---------- Encabezado ----------
    if (fs.existsSync(LOGO)) doc.image(LOGO, X, 34, { height: 48 });
    const emp = [textos.empresa.razonSocial, textos.empresa.rfc && `RFC ${textos.empresa.rfc}`].filter(Boolean).join('   ');
    const suc = [`Sucursal ${extra.nombreSucursal || c.sucursal}`, contactoSuc.direccion, contactoSuc.telefono || textos.empresa.telefono, textos.empresa.sitio].filter(Boolean).join('  ·  ');
    doc.font('Helvetica').fontSize(8).fillColor(GRIS);
    if (emp) doc.text(emp, X, 88, { width: 300 });
    doc.text(suc, X, emp ? 99 : 88, { width: 300 });

    // Caja de folio
    const bx = X + W - 210;
    doc.roundedRect(bx, 30, 210, 82, 6).fill(AZUL);
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#FFFFFF').text('COTIZACIÓN', bx, 40, { width: 210, align: 'center' });
    doc.font('Helvetica').fontSize(10).text(c.folio, bx, 60, { width: 210, align: 'center' });
    doc.fontSize(8).fillColor('#CFE2F0')
      .text(`Fecha: ${fecha(emitida)}`, bx, 78, { width: 210, align: 'center' })
      .text(`Válida hasta: ${fecha(vence)}`, bx, 90, { width: 210, align: 'center' });
    doc.moveTo(X, 122).lineTo(X + W, 122).lineWidth(2.5).strokeColor(ROJO).stroke();

    // ---------- Cliente / condiciones ----------
    let y = 134;
    const cajaW = (W - 12) / 2;
    // Recuadros de cliente y condiciones: la altura se calcula según el contenido
    // (nombres largos ocupan hasta 2 líneas y empujan lo demás hacia abajo).
    const anchoTxt = cajaW - 24;
    const estilo = (fuerte) => doc.font(fuerte ? 'Helvetica-Bold' : 'Helvetica').fontSize(fuerte ? 11 : 9);
    const altoLinea = ([txt, fuerte]) => {
      if (!txt) return 0;
      estilo(fuerte);
      return Math.min(doc.heightOfString(txt, { width: anchoTxt }), doc.currentLineHeight(true) * (fuerte ? 3 : 2)) + 3;
    };
    const cli = c.cliente || {};
    const asesor = extra.asesor || {};
    const nombreAsesor = asesor.nombreCompleto || asesor.nombre || (c.asesor && c.asesor.nombre) || c.registra;
    const veh = c.vehiculo;
    const lineasCli = [
      [cli.nombre, true],
      [cli.clave ? `No. de cliente ${cli.clave}` : 'Cliente de mostrador'],
      [cli.rfc && `RFC ${cli.rfc}`],
      [[cli.email, cli.telefono].filter(Boolean).join('   ')],
      [veh && `Vehículo: ${[veh.marca, veh.modelo, veh.anio || ''].filter(Boolean).join(' ')}${veh.placas ? `, placas ${veh.placas}` : ''}${c.km ? `, ${Number(c.km).toLocaleString('es-MX')} km` : ''}`],
      [c.observaciones && `Observaciones: ${c.observaciones}`],
    ];
    const lineasCond = [
      [c.diasCredito ? `Crédito a ${c.diasCredito} días` : 'Pago de contado', true],
      [`Tipo de cliente: ${c.categoriaNombre}`],
      [`Atiende: ${nombreAsesor}`],
      [asesor.correo],
      ...(c.auditoria?.especiales && !c.auditoria.autorizada ? [['Condiciones especiales: sujetas a autorización', false, ROJO]] : []),
    ];
    const altoCaja = Math.max(...[lineasCli, lineasCond].map(ls => ls.reduce((s, l) => s + altoLinea(l), 0))) + 32;
    const caja = (x, titulo, lineas) => {
      doc.roundedRect(x, y, cajaW, altoCaja, 6).fill(FONDO);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(AZUL).text(titulo, x + 12, y + 10);
      let yy = y + 24;
      lineas.forEach((l) => {
        const [txt, fuerte, color] = l;
        if (!txt) return;
        const alto = altoLinea(l);
        estilo(fuerte).fillColor(color || (fuerte ? TINTA : GRIS)).text(txt, x + 12, yy, { width: anchoTxt, height: alto, ellipsis: true });
        yy += alto;
      });
    };
    caja(X, 'CLIENTE', lineasCli);
    caja(X + cajaW + 12, 'CONDICIONES', lineasCond);

    // ---------- Partidas ----------
    y += altoCaja + 14;
    const cols = [
      { k: 'foto', t: '', w: 46 }, { k: 'desc', t: 'Producto', w: 196 }, { k: 'cant', t: 'Cant.', w: 34, a: 'center' },
      { k: 'lista', t: 'P. lista', w: 62, a: 'right' }, { k: 'dto', t: 'Desc.', w: 40, a: 'right' }, { k: 'promo', t: 'Promo.', w: 42, a: 'right' },
      { k: 'unit', t: 'P. unitario', w: 64, a: 'right' }, { k: 'imp', t: 'Importe', w: W - 484, a: 'right' },
    ];
    const encabezadoTabla = () => {
      doc.rect(X, y, W, 22).fill(AZUL_OSC);
      let x = X;
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF');
      cols.forEach(col => { doc.text(col.t, x + 4, y + 7, { width: col.w - 8, align: col.a || 'left' }); x += col.w; });
      y += 22;
    };
    encabezadoTabla();
    let lista = 0, n = 0;
    const GRUPOS = [['llanta', 'Llantas'], ['accesorio', 'Accesorios'], ['servicio', 'Servicios']];
    const tipoDe = (l) => l.tipo || 'llanta';
    const hayVarios = GRUPOS.filter(([t]) => c.lineas.some(l => tipoDe(l) === t)).length > 1;
    for (const [tipo, titulo] of GRUPOS) {
      const del = c.lineas.filter(l => tipoDe(l) === tipo);
      if (!del.length) continue;
      if (hayVarios) {
        // El título de grupo no se queda solo al final de la página.
        if (y + 16 + 52 > ABAJO - 20) { doc.addPage(); y = 40; encabezadoTabla(); }
        doc.font('Helvetica-Bold').fontSize(9).fillColor(AZUL).text(titulo, X + 4, y + 4, { lineBreak: false });
        y += 16;
      }
      for (const l of del) {
        const servicio = l.tipo === 'servicio';
        const art = servicio ? {} : articulos.get(l.clave) || {};
        const { medida, resto } = partirDescripcion(l.descripcion);
        // Servicio: descripción completa en negritas (varias líneas si hace falta); el renglón crece lo necesario.
        const anchoDesc = cols[1].w - 8;
        let alto = 52;
        if (servicio) {
          doc.font('Helvetica-Bold').fontSize(9.5);
          alto = Math.max(34, Math.min(doc.heightOfString(l.descripcion || ' ', { width: anchoDesc }), 60) + 16);
        }
        if (y + alto > ABAJO - 20) { doc.addPage(); y = 40; encabezadoTabla(); }
        if (n++ % 2) doc.rect(X, y, W, alto).fill(FONDO);
        let x = X;
        const foto = servicio ? fotoServicio : fotos.get(l.clave);
        if (foto) doc.image(foto, x + 5, y + (servicio ? 4 : 6), { fit: servicio ? [26, 26] : [36, 36], align: 'center', valign: 'center' });
        x += cols[0].w;
        if (servicio) {
          doc.font('Helvetica-Bold').fontSize(9.5).fillColor(TINTA)
            .text(l.descripcion || '', x + 4, y + 8, { width: anchoDesc, height: alto - 12, ellipsis: true });
        } else {
          // Descripción en 3 líneas: medida + modelo / marca y clave / disponibilidad
          // Medida en negritas + modelo, recortado a una línea para no encimarse.
          doc.font('Helvetica-Bold').fontSize(9.5);
          const med = medida || l.clave, wMed = doc.widthOfString(med + ' ');
          doc.fillColor(TINTA).text(med, x + 4, y + 6, { lineBreak: false });
          doc.font('Helvetica').fontSize(9.5);
          let modelo = resto || '';
          while (modelo && doc.widthOfString(modelo) > anchoDesc - wMed) modelo = modelo.slice(0, -2).trimEnd() + '…';
          if (modelo) doc.text(modelo, x + 4 + wMed, y + 6, { lineBreak: false });
          doc.font('Helvetica').fontSize(7.5).fillColor(GRIS)
            .text([art.marca, `Clave ${l.clave}`, art.mspn && `MSPN ${art.mspn}`].filter(Boolean).join('  ·  '), x + 4, y + 20, { width: cols[1].w - 8, lineBreak: false, ellipsis: true });
          const disp = art.existenciaSucursal == null ? '' : art.existenciaSucursal >= l.cantidad ? 'Disponible en sucursal'
            : art.existenciaRed >= l.cantidad ? 'Disponible bajo pedido (otra sucursal)' : 'Sujeto a disponibilidad';
          const colorDisp = disp.startsWith('Disponible en') ? VERDE : AMBAR;
          if (disp) doc.font('Helvetica-Bold').fontSize(7.5).fillColor(colorDisp).text(disp, x + 4, y + 32, { width: cols[1].w - 8, lineBreak: false });
        }
        x += cols[1].w;
        const yc = servicio ? y + (alto - 11) / 2 : y + 18;   // las cifras del servicio van centradas en su renglón
        const celda = (txt, col, opt = {}) => {
          doc.font(opt.fuerte ? 'Helvetica-Bold' : 'Helvetica').fontSize(opt.size || 9).fillColor(opt.color || TINTA)
            .text(txt, x + 4, yc, { width: col.w - 8, align: col.a, lineBreak: false });
          x += col.w;
        };
        const listaConIva = l.precio.lista * (l.precio.iva > 0 ? 1.16 : 1);
        lista += listaConIva * l.cantidad;
        celda(String(l.cantidad), cols[2], { fuerte: true });
        celda(dinero(listaConIva), cols[3], { color: GRIS, size: 8.5 });
        celda(l.precio.descuento ? pct(l.precio.descuento) : '—', cols[4], { color: l.precio.descuento ? VERDE : GRIS });
        celda(l.precio.promocion ? pct(l.precio.promocion) : '—', cols[5], { color: l.precio.promocion ? VERDE : GRIS });
        celda(dinero(l.precio.pneto), cols[6]);
        celda(dinero(l.importe), cols[7], { fuerte: true });
        if (l.precio.nc) doc.font('Helvetica').fontSize(7).fillColor(VERDE).text(`Incluye nota de crédito ${pct(l.precio.nc)}`, X + cols[0].w + cols[1].w, y + (servicio ? alto - 12 : 32), { width: 250, lineBreak: false });
        y += alto;
        doc.moveTo(X, y).lineTo(X + W, y).lineWidth(0.5).strokeColor(LINEA).stroke();
      }
    }

    // ---------- Totales ----------
    const t = c.totales;
    const ahorro = Math.max(0, Math.round((lista - t.total) * 100) / 100);
    if (y + 150 > ABAJO) { doc.addPage(); y = 40; }
    y += 12;
    const tx = X + W - 230;
    const filaTot = (k, v, color) => {
      doc.font('Helvetica').fontSize(9.5).fillColor(GRIS).text(k, tx, y, { width: 120 })
        .fillColor(color || TINTA).text(v, tx + 120, y, { width: 110, align: 'right' });
      y += 15;
    };
    const yNotas = y;
    filaTot(`Precio de lista (${t.piezas} ${t.piezas === 1 ? 'pieza' : 'piezas'})`, dinero(lista), GRIS);
    if (ahorro > 0.009) filaTot('Su ahorro', '- ' + dinero(ahorro), VERDE);
    filaTot('Subtotal', dinero(t.subtotal));
    filaTot('IVA 16%', dinero(t.iva));
    y += 4;
    doc.roundedRect(tx - 8, y, 238, 34, 5).fill(AZUL);
    doc.font('Helvetica-Bold').fontSize(11).fillColor('#FFFFFF').text('TOTAL', tx, y + 11, { width: 100 });
    doc.fontSize(17).text(dinero(t.total), tx + 70, y + 8, { width: 152, align: 'right' });
    y += 42;
    doc.font('Helvetica').fontSize(7.5).fillColor(GRIS).text(`(${importeConLetra(t.total)})`, tx - 8, y, { width: 238, align: 'right' });

    const yDer = y + doc.heightOfString(`(${importeConLetra(t.total)})`, { width: 238 }) + 4;

    // Columna izquierda (junto a los totales): notas y condiciones comerciales.
    const izqW = W - 262;
    let yi = yNotas;
    if (c.notas) {
      doc.font('Helvetica').fontSize(8.5);
      const altoN = Math.min(60, doc.heightOfString(c.notas, { width: izqW - 20 })) + 26;
      doc.roundedRect(X, yi, izqW, altoN, 5).fill(TINTE);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(AZUL).text('NOTAS', X + 10, yi + 8);
      doc.font('Helvetica').fontSize(8.5).fillColor(TINTA).text(c.notas, X + 10, yi + 20, { width: izqW - 20, height: altoN - 24, ellipsis: true });
      yi += altoN + 10;
    }
    const condiciones = [...textos.leyendas, `Vigencia: ${textos.vigenciaDias} días naturales (hasta el ${fecha(vence)}).`,
      c.diasCredito ? `Forma de pago: crédito a ${c.diasCredito} días, sujeto a la línea de crédito autorizada.` : 'Forma de pago: contado.',
      ...textos.condiciones];
    doc.font('Helvetica-Bold').fontSize(8).fillColor(AZUL).text('CONDICIONES COMERCIALES', X, yi);
    yi += 12;
    doc.font('Helvetica').fontSize(7.5).fillColor(TINTA);
    condiciones.forEach(txt => {
      doc.text(`•  ${txt}`, X, yi, { width: izqW });
      yi += doc.heightOfString(`•  ${txt}`, { width: izqW }) + 2.5;
    });
    y = Math.max(yi, yDer) + 34;
    if (y + 60 > ABAJO) { doc.addPage(); y = 70; }

    // ---------- Firmas ----------
    // (espacio ya reservado arriba)
    const fw = (W - 60) / 2;
    // Contacto en dos líneas (puesto y teléfono / celular y correo) para que ningún número se parta al envolver.
    const unir = (...xs) => xs.filter(Boolean).join('  ·  ');
    const rolAsesor = [unir(asesor.puesto || 'Asesor de servicio', asesor.telefono && `Tel. ${asesor.telefono}${asesor.extension ? ` ext. ${asesor.extension}` : ''}`),
      unir(asesor.celular && `Cel. ${asesor.celular}`, asesor.correo)].filter(Boolean).join('\n');
    [[X, nombreAsesor, rolAsesor], [X + fw + 60, cli.clave ? cli.nombre : '', 'Nombre, firma y fecha de aceptación del cliente']].forEach(([fx, nombre, rol]) => {
      doc.moveTo(fx, y).lineTo(fx + fw, y).lineWidth(0.8).strokeColor(TINTA).stroke();
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(TINTA);
      const altoNom = Math.min(doc.heightOfString(nombre || ' ', { width: fw }), 22);
      doc.text(nombre || ' ', fx, y + 5, { width: fw, align: 'center', height: altoNom, ellipsis: true });
      doc.font('Helvetica').fontSize(7.5).fillColor(GRIS).text(rol, fx, y + 7 + altoNom, { width: fw, align: 'center' });
    });

    // ---------- Pie en todas las páginas ----------
    const rango = doc.bufferedPageRange();
    for (let i = 0; i < rango.count; i++) {
      doc.switchToPage(i);
      // Marca de agua: no usar una cotización descartada ni una sin autorizar.
      const marca = c.estado === 'cancelada' ? 'DESCARTADA'
        : c.auditoria?.especiales && !c.auditoria.autorizada ? 'POR AUTORIZAR' : null;
      if (marca) {
        doc.save().rotate(-30, { origin: [doc.page.width / 2, doc.page.height / 2] })
          .font('Helvetica-Bold').fontSize(marca.length > 10 ? 70 : 90).fillColor(ROJO).fillOpacity(0.12)
          .text(marca, 0, doc.page.height / 2 - 45, { width: doc.page.width, align: 'center', lineBreak: false })
          .restore();
        doc.fillOpacity(1);
      }
      doc.page.margins.bottom = 0;   // el pie va bajo el margen; sin esto PDFKit abriría otra página
      const py = doc.page.height - 30;
      doc.moveTo(X, py - 6).lineTo(X + W, py - 6).lineWidth(0.5).strokeColor(LINEA).stroke();
      doc.font('Helvetica').fontSize(7).fillColor(GRIS)
        .text(`${textos.empresa.nombre}  ·  ${c.folio}`, X, py, { width: W / 2, lineBreak: false })
        .text(`Página ${i + 1} de ${rango.count}`, X + W / 2, py, { width: W / 2, align: 'right', lineBreak: false });
    }
    doc.end();
  });
}

module.exports = { generarPdf, partirDescripcion };

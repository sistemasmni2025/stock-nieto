/**
 * Excel de existencias. Réplica del procedure GeneXus ExportarTodoExcel
 * (fuente vigente entregada el 2026-10-14):
 *  - Por sucursal: existencia = almstock + almpenrec si almExisTeorica > 0, y su
 *    pendiente de recibir (en GeneXus esa columna solo la veían CESAR.ZENON y
 *    BARIZA; aquí no hay login, así que va para todos).
 *  - La sucursal WEB (16) no va en el Excel.
 *  - P. Lista = almplist (almpprem para Premium, categoría 12).
 *  - Status F y G con CalcularPrecios; los demás a precio de lista sin descuentos.
 *  - Existencia disponible = suma de las sucursales; reservados OV y
 *    OS + evidencias + almacén virtual.
 * No se copian dos errores del original: el pendiente de Renovado se escribía en
 * la columna de Irapuato y el de Altamira tomaba el de WEB.
 */
const ExcelJS = require('exceljs');

const SIN_EXCEL = ['WEB'];

async function generarExcel(articulos, sucursales, { categoria = 'Piso', categ = 1, credito = 'Contado', alcance = 'busqueda',
  clases = {}, marcas = {} } = {}) {
  const suc = sucursales.filter(s => !SIN_EXCEL.includes(s.clave));
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Stock Nieto';
  const ws = wb.addWorksheet('Existencias', { views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }] });

  const hoy = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
  ws.getCell('A1').value = 'LISTA DE EXISTENCIAS';
  ws.getCell('A1').font = { bold: true, size: 15, color: { argb: 'FF005C96' } };
  ws.getCell('A3').value = `Lista de Precios al ${hoy}. Cliente ${categoria}, ${credito}. ${alcance === 'todo' ? 'Todo el catálogo' : 'Búsqueda filtrada'}`;
  ws.getCell('A3').font = { bold: true, size: 12, color: { argb: 'FF005C96' } };

  const enc = ['Clave de Artículo', 'Nombre', 'Status', 'No. Parte', 'Grupo', 'Clasificación', 'Marca'];
  suc.forEach(s => enc.push(s.nombre, `${s.nombre} pendiente de recibir`));
  enc.push('P. Lista', 'Descuento', 'Promoción', 'P. Venta', 'IVA', 'P. Neto',
    'Existencia Disponible', 'Reservado Ov', 'Reservado Os, evidencias y Almacen Virtual');

  const fila = ws.getRow(5);
  fila.values = enc;
  fila.font = { bold: true, italic: true, color: { argb: 'FFFFFFFF' } };
  fila.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF005C96' } }; });

  for (const a of articulos) {
    const x = a.excel;
    const v = [a.clave, a.descripcion, a.status, a.mspn, a.grupo.nombre, clases[a.grupo.clase] || '', marcas[a.marca.codigo] || ''];
    let suma = 0;
    suc.forEach(s => { const q = x.existencia[s.clave] || 0; suma += q; v.push(q, x.pendiente[s.clave] || 0); });

    const lista = Number(categ) === 12 && x.almpprem ? x.almpprem : x.plist;
    const conMotor = ['F', 'G'].includes(String(a.status || '').toUpperCase());
    const descuento = conMotor ? a.precio.descuento : 0;
    const promocion = conMotor ? a.precio.promocion : 0;
    const pventa = conMotor ? a.precio.pventa : x.plist;
    const iva = conMotor ? a.precio.iva : (x.sinIva ? 0 : Math.round(pventa * 16) / 100);
    v.push(lista, descuento / 100, promocion / 100, pventa, iva, Math.round((pventa + iva) * 100) / 100, suma, x.ov, x.os);
    ws.addRow(v);
  }

  const base = 7 + suc.length * 2;
  ws.getColumn(1).width = 12; ws.getColumn(2).width = 44; ws.getColumn(5).width = 26;
  [1, 4, 5, 6].forEach(i => { ws.getColumn(base + i).numFmt = '$#,##0.00'; });
  [2, 3].forEach(i => { ws.getColumn(base + i).numFmt = '0.00%'; });
  return wb.xlsx.writeBuffer();
}

module.exports = { generarExcel, SIN_EXCEL };

const { test } = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const { generarExcel } = require('../exportar');

const suc = [{ clave: 'QRO', nombre: 'Queretaro' }, { clave: 'CEL', nombre: 'Celaya' }, { clave: 'WEB', nombre: 'Web' }];
const art = (o = {}) => ({ clave: 'BLT-758', descripcion: '245/75R17 ADVANTAGE CONTROL HT 112T', status: 'G', mspn: '18534',
  grupo: { clave: '21', nombre: 'AUTO BFGOODRICH', clase: 'A' }, marca: { codigo: 'BF', nombre: 'BFGoodrich' },
  precio: { lista: 4079.84, descuento: 25, promocion: 0, pventa: 3059.88, iva: 489.58, pneto: 3549.46 },
  excel: { existencia: { QRO: 4, CEL: 3, WEB: 9 }, pendiente: { QRO: 0, CEL: 2, WEB: 0 }, ov: 1, os: 0, plist: 4079.84, almpprem: 0, sinIva: false },
  ...o });

async function hoja(arts, opc) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await generarExcel(arts, suc, { clases: { A: 'Auto / Camioneta' }, marcas: { BF: 'BF GOODRICH' }, ...opc }));
  return wb.getWorksheet('Existencias');
}

test('Excel con encabezados de ExportarTodoExcel, sin la sucursal WEB', async () => {
  const ws = await hoja([art()]);
  assert.deepStrictEqual(ws.getRow(5).values.slice(1),
    ['Clave de Artículo', 'Nombre', 'Status', 'No. Parte', 'Grupo', 'Clasificación', 'Marca',
      'Queretaro', 'Queretaro pendiente de recibir', 'Celaya', 'Celaya pendiente de recibir',
      'P. Lista', 'Descuento', 'Promoción', 'P. Venta', 'IVA', 'P. Neto',
      'Existencia Disponible', 'Reservado Ov', 'Reservado Os, evidencias y Almacen Virtual']);
  const f = ws.getRow(6).values.slice(1);
  assert.deepStrictEqual(f.slice(4, 11), ['AUTO BFGOODRICH', 'Auto / Camioneta', 'BF GOODRICH', 4, 0, 3, 2]);
  assert.strictEqual(f[16], 3549.46);
  assert.strictEqual(f[17], 7);   // existencia disponible = suma de sucursales del Excel
});

test('status distinto de F y G va a precio de lista', async () => {
  const ws = await hoja([art({ status: 'O' })]);
  const f = ws.getRow(6).values.slice(1);
  assert.deepStrictEqual(f.slice(11, 17), [4079.84, 0, 0, 4079.84, 652.77, 4732.61]);
});

test('Premium (12) usa almpprem como P. Lista', async () => {
  const ws = await hoja([art({ excel: { ...art().excel, almpprem: 3900 } })], { categ: 12 });
  assert.strictEqual(ws.getRow(6).getCell(12).value, 3900);
});

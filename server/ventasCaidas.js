/**
 * Ventas caídas — réplica del web panel GeneXus NuevaVC (Existencias.txt:17073).
 *
 * Combos y valores tomados del formulario en vivo (com.existencias.nuevavc).
 * Si la sucursal elegida SÍ tiene existencia de la clave, el primer guardado
 * avisa y solo se guarda al confirmar (igual que el `&band` de GeneXus).
 * El renglón replica lo que guarda GeneXus (CrearVc), visto en producción:
 * SucursalVcId = SucursalId real, Fecha = día, FechaVenta vacía (1000-01-01),
 * Factura y bodegas en 0, e Info = fotografía de existencias en las sucursales.
 *
 * Escritura SOLO en la base local de pruebas (db.escribirLocal).
 */
const db = require('./db');

// valor del combo → [nombre, SucursalId real para revisar existencia (CASE de NuevaVC)]
const SUCURSALES_VC = {
  1: ['Celaya', 3], 2: ['Querétaro', 2], 3: ['San Luis Potosí', 4], 4: ['Aguascalientes', 5],
  5: ['León', 6], 6: ['Irapuato', 7], 11: ['Guadalajara', 10], 12: ['Paseo Moral', 9],
  14: ['Silao', 11], 18: ['Tlalnepantla', 15], 15: ['Irapuato Centro', 12], 19: ['Altamira', 17],
  20: ['La Viga', 20], 23: ['San Juan del Río', 23],
};
const CONCEPTOS = { S: 'Sin existencia en sucursal', N: 'Sin existencia en MNI', M: 'Sin existencia en Michelin',
  D: 'Descontinuado', C: 'Compra con otro proveedor', E: 'En consignaciones' };
const ORIGENES = { S: 'Transferencia de otra sucursal', C: 'Proveedor externo', M: 'Michelin', B: 'Bodega central' };

const CLAVE_NO_EXISTE = 'NOEXIST';

function opciones() {
  return {
    sucursales: Object.entries(SUCURSALES_VC).map(([v, [n, id]]) => ({ valor: Number(v), nombre: n, sucursalId: id })),
    conceptos: Object.entries(CONCEPTOS).map(([valor, nombre]) => ({ valor, nombre })),
    origenes: Object.entries(ORIGENES).map(([valor, nombre]) => ({ valor, nombre })),
  };
}

function validarVC(b = {}) {
  const e = {};
  const clave = String(b.clave || '').trim().toUpperCase();
  const cliente = String(b.cliente || '').trim();
  const cantidad = Number(b.cantidad);
  const sucursal = Number(b.sucursal);
  if (!clave || clave.length > 7) e.clave = 'Clave inválida';
  if (!SUCURSALES_VC[sucursal]) e.sucursal = 'Elige una sucursal';
  if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 9999) e.cantidad = 'La cantidad debe ser un número entero mayor a 0';
  if (!cliente) e.cliente = 'Escribe el nombre del cliente';
  else if (cliente.length > 90) e.cliente = 'Máximo 90 caracteres';
  if (!CONCEPTOS[b.concepto]) e.concepto = 'Elige el motivo';
  if (!['S', 'N'].includes(b.efectuada)) e.efectuada = 'Indica si se cerró la venta';
  if (!ORIGENES[b.origen]) e.origen = 'Elige qué deseas realizar';
  const comentario = String(b.comentario || '').trim();
  if (comentario.length > 50) e.comentario = 'Máximo 50 caracteres';
  // Quién registra: evidencia del histórico (UsuarioLoginVc, como en GeneXus).
  const usuario = String(b.usuario || '').trim().toUpperCase();
  if (!usuario) e.usuario = 'Escribe quién registra';
  else if (usuario.length > 20) e.usuario = 'Máximo 20 caracteres';
  if (Object.keys(e).length) return { ok: false, errores: e };
  return { ok: true, datos: { clave, cliente, cantidad, sucursal, concepto: b.concepto, efectuada: b.efectuada,
    // GeneXus solo guardaba el origen si se cerró la venta; aquí se pregunta
    // "¿Qué deseas realizar?" siempre y se guarda siempre.
    origen: b.origen, comentario, usuario, confirmar: b.confirmar === true } };
}

async function registrarVC(body) {
  const v = validarVC(body);
  if (!v.ok) return { estado: 400, errores: v.errores };
  const d = v.datos;

  if (d.clave !== CLAVE_NO_EXISTE && !d.confirmar) {
    const filas = await db.leer('SELECT almstock FROM sucursalarticulo WHERE almcve = ? AND SucursalId = ?',
      [d.clave, SUCURSALES_VC[d.sucursal][1]]);
    const existencia = filas.length ? Number(filas[0].almstock) || 0 : 0;
    if (existencia > 0) return { estado: 409, existencia, sucursal: SUCURSALES_VC[d.sucursal][0] };
  }

  // Fotografía de existencias al momento de registrar (VentasCaidasInfo de GeneXus).
  const exis = d.clave === CLAVE_NO_EXISTE ? [] : await db.leer(
    `SELECT TRIM(su.SucursalNombre) AS nombre, sa.almstock AS n
     FROM sucursalarticulo sa JOIN sucursal su ON su.SucursalId = sa.SucursalId
     WHERE sa.almcve = ? AND sa.almstock > 0 ORDER BY sa.SucursalId`, [d.clave]);
  const info = exis.length
    ? ' ' + exis.map(x => `${String(x.nombre).toUpperCase()} :${String(Number(x.n)).padStart(9)}.  `).join('')
    : 'Sin existencia en sucursales';

  const r = await db.escribirLocal(
    `INSERT INTO ventascaidas (VentasCaidasId, VentasCaidasFecha, VentasCaidasCliente, VentasCaidasCantidad,
       VentasCaidasConcepto, VentasCaidasComentario, VentasCaidasEfectuada, VentasCaidasFechaVenta, VentasCaidasFactura,
       VentasCaidasRemplazoVenta, SucursalVcId, AlmCveVc, UsuarioLoginVc, VentasCaidasInfo,
       VentasCaidasOrdEmb, VentasCaidasBod05, VentasCaidasBod21, VentasCaidasBackOrd, VentasCaidasGama)
     SELECT IFNULL(MAX(VentasCaidasId), 0) + 1, CURDATE(), ?, ?, ?, ?, ?, '1000-01-01', 0, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0
     FROM ventascaidas`,
    [d.cliente, d.cantidad, d.concepto, d.comentario, d.efectuada, d.origen, SUCURSALES_VC[d.sucursal][1],
      d.clave, d.usuario, info]);
  return { estado: 201, guardada: r.affectedRows === 1 };
}

module.exports = { SUCURSALES_VC, CONCEPTOS, ORIGENES, CLAVE_NO_EXISTE, opciones, validarVC, registrarVC };

/**
 * Textos y datos de empresa que aparecen en el PDF de la cotización.
 * Edita aquí (o con variables en .env) sin tocar el diseño del PDF.
 * Lo que esté vacío simplemente no se imprime: no se inventan datos.
 */
const config = require('./config');
const v = (k, d = '') => config.valor(k, d) ?? d;

module.exports = {
  empresa: {
    nombre: v('EMPRESA_NOMBRE', 'Multillantas Nieto'),
    razonSocial: v('EMPRESA_RAZON_SOCIAL'),
    rfc: v('EMPRESA_RFC'),
    sitio: v('EMPRESA_SITIO'),
    telefono: v('EMPRESA_TELEFONO'),
  },
  // Dirección y teléfono por sucursal (clave: { direccion, telefono }). Vacío = no se imprime.
  sucursales: (() => { try { return JSON.parse(v('SUCURSALES_CONTACTO_JSON', '{}')) } catch { return {} } })(),
  vigenciaDias: Number(v('COTIZACION_VIGENCIA_DIAS', 7)) || 7,
  // Leyendas que van al inicio de las condiciones comerciales. COTIZACION_GARANTIA vacío = sin leyenda de garantía.
  leyendas: [
    v('COTIZACION_GARANTIA', 'Garantía de 90 días ante defecto de fábrica.'),
    'Precios sujetos a cambio sin previo aviso.',
  ].filter(Boolean),
  condiciones: [
    'Precios en pesos mexicanos (MXN) por pieza, con IVA incluido.',
    'Las existencias se confirman al momento de formalizar el pedido.',
    'La disponibilidad indicada corresponde a la fecha de esta cotización.',
    'Esta cotización no constituye una factura ni un comprobante fiscal.',
  ],
};

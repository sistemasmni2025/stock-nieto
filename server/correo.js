/**
 * Correo de cotizaciones.
 *
 * Modo pruebas: mientras MAIL_PRUEBA tenga valor, TODO envío se manda solo a
 * esa dirección (el destinatario real se menciona en el asunto). Si no hay
 * servidor de correo configurado, el envío se rechaza con un mensaje claro.
 */
const nodemailer = require('nodemailer');
const config = require('./config');

let transporte = null;
function obtenerTransporte() {
  if (!config.MAIL_HOST) throw Object.assign(new Error('El envío de correo aún no está configurado (MAIL_HOST).'), { estado: 503 });
  if (!transporte) {
    transporte = nodemailer.createTransport({
      host: config.MAIL_HOST, port: config.MAIL_PORT, secure: config.MAIL_PORT === 465,
      auth: config.MAIL_USER ? { user: config.MAIL_USER, pass: config.MAIL_PASS } : undefined,
    });
  }
  return transporte;
}

async function enviarCotizacion({ para, cotizacion, pdf, nota }) {
  const t = obtenerTransporte();
  const prueba = config.MAIL_PRUEBA;
  // Mientras se prueba, nunca se manda a clientes reales.
  if (!prueba && String(config.MAIL_REAL).toLowerCase() !== 'on') {
    throw Object.assign(new Error('Envío en modo pruebas: configura MAIL_PRUEBA con tu correo de prueba.'), { estado: 503 });
  }
  const destino = prueba || para;
  const asunto = `Cotización ${cotizacion.folio} - Multillantas Nieto` + (prueba ? ` [PRUEBA, para: ${para}]` : '');
  const esc = (s) => String(s || '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  await t.sendMail({
    from: config.MAIL_FROM, to: destino, subject: asunto,
    html: `<p>Hola ${esc(cotizacion.cliente.nombre)}:</p>
      <p>Te compartimos la cotización <b>${esc(cotizacion.folio)}</b> por un total de
      <b>$${cotizacion.totales.total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}</b>.</p>
      ${nota ? `<p>${esc(nota)}</p>` : ''}
      <p>Quedamos a tus órdenes.<br>Multillantas Nieto, ${esc(cotizacion.asesor?.nombre || cotizacion.registra)}</p>`,
    attachments: [{ filename: `${cotizacion.folio}.pdf`, content: pdf, contentType: 'application/pdf' }],
  });
  return { enviadoA: destino, prueba: !!prueba };
}

module.exports = { enviarCotizacion };

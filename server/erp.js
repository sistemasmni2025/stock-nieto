/**
 * ERP (web services GeneXus por sucursal). SOLO servicios de consulta.
 *
 * Lista blanca: cualquier servicio que no esté aquí se rechaza. `aoventa`,
 * `awsoservicio` (crean órdenes) y `awspv` NO están y no deben agregarse sin
 * autorización explícita.
 *
 *   acategoriacliente: Clicve → Categncve, Clidcred, Agecve, Agenom, Agecorreo
 *     (WSDL leído el 2026-10-14; mismo servicio que usa Nieto 360° en compra.js).
 *   aclientesos: SOLO Tp A (asesores de piso), C (buscar clientes), V (vehículos).
 *     Tp P (alta de vehículo) y N (alta de cliente) ESCRIBEN y están prohibidos.
 */
const fs = require('fs');
const config = require('./config');
const cache = require('./cache');

const PERMITIDOS = {
  acategoriacliente: { objeto: 'CategoriaCliente', accion: 'MultiJavaaction/ACATEGORIACLIENTE.Execute' },
  aclientesos: { objeto: 'ClientesOS', accion: 'MultiJavaaction/ACLIENTESOS.Execute' },
};
const TP_PERMITIDOS = ['A', 'C', 'V'];

let hosts = null;
function urlDe(sucursalId, servicio, { sinRespaldo = false } = {}) {
  if (!PERMITIDOS[servicio]) throw new Error(`Servicio del ERP no permitido: ${servicio}`);
  if (!hosts) {
    try { hosts = JSON.parse(fs.readFileSync(config.WS_HOSTS_FILE, 'utf8')); }
    catch (e) { throw new Error('No se encontró la configuración del ERP (WS_HOSTS_FILE)'); }
  }
  const s = hosts.sucursales || {};
  const propia = s[String(sucursalId)] || {};
  if (servicio === 'aclientesos') {
    if (propia.aclientesos) return propia.aclientesos;
    return propia.acategoriacliente ? propia.acategoriacliente.replace(/\/acategoriacliente$/, '/aclientesos') : null;
  }
  // La sucursal pedida; si no tiene el servicio, Celaya (3), donde viven los clientes (salvo que se pida sin respaldo).
  return propia[servicio] || (sinRespaldo ? null : (s['3'] && s['3'][servicio])) || null;
}

const xmlEsc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const campo = (xml, n) => {
  const m = xml.match(new RegExp(`<(?:\\w+:)?${n}>([^<]*)</(?:\\w+:)?${n}>`, 'i'));
  return m ? m[1].trim() : null;
};

async function llamar(sucursalId, servicio, cuerpo, opciones = {}) {
  const url = urlDe(sucursalId, servicio, opciones);
  if (!url) throw new Error('El ERP no tiene configurado este servicio');
  const { objeto, accion } = PERMITIDOS[servicio];
  const sobre = `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">` +
    `<soap:Body><${objeto}.Execute xmlns="MultiJava">${cuerpo}</${objeto}.Execute></soap:Body></soap:Envelope>`;
  const r = await fetch(url, {
    method: 'POST', body: sobre, signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'text/xml; charset=utf-8', SOAPAction: accion },
  });
  const xml = await r.text();
  if (!r.ok) throw new Error(`ERP respondió ${r.status}`);
  const falla = campo(xml, 'faultstring');
  if (falla) throw new Error(`ERP: ${falla}`);
  return xml;
}

/**
 * Categoría, días de crédito y asesor del cliente según el ERP. null si el ERP no lo conoce.
 * sinRespaldo: no cae a Celaya si la sucursal no tiene el servicio (las condiciones autorizadas son de la sucursal).
 */
async function categoriaCliente(sucursalId, clicve, { sinRespaldo = false } = {}) {
  const clave = parseInt(clicve, 10);
  if (!Number.isInteger(clave) || clave <= 0) return null;
  return cache.recordar(`erp:cat:${sucursalId}:${clave}:${sinRespaldo ? 's' : 'r'}`, 120, async () => {
    const xml = await llamar(sucursalId, 'acategoriacliente', `<Clicve>${xmlEsc(clave)}</Clicve>`, { sinRespaldo });
    const categ = parseInt(campo(xml, 'Categncve'), 10) || 0;
    if (!categ) return null;   // el ERP regresa 0 cuando no existe el cliente
    return {
      categoria: categ,
      diasCredito: parseInt(campo(xml, 'Clidcred'), 10) || 0,
      asesor: { id: parseInt(campo(xml, 'Agecve'), 10) || 0, nombre: campo(xml, 'Agenom') || '', correo: campo(xml, 'Agecorreo') || '' },
    };
  });
}

const VACIO_CLIENTE = ['clicve', 'clinom', 'clirazons', 'regimenclave', 'regimennombre', 'clirfc', 'Domicilio', 'Domicilio2', 'Ciudad',
  'Estadoclave', 'EstadoNombre', 'CodigoPostal', 'Categoria', 'DiasCredito', 'Climail', 'CliTel']
  .map(n => `<${n}>${['clicve', 'Estadoclave', 'DiasCredito'].includes(n) ? 0 : ''}</${n}>`).join('');
const VACIO_PLACAS = ['autplac', 'autmarca', 'autmod', 'autanio', 'autcolor', 'autmotor', 'autserie']
  .map(n => `<${n}>${n === 'autanio' ? 0 : ''}</${n}>`).join('');

/** Cuerpo de ClientesOS.Execute. Candado: solo Tp A, C o V. */
function sobreClientesOS({ tp, criterio = '', clicve = 0 } = {}) {
  if (!TP_PERMITIDOS.includes(tp)) throw new Error(`Tp no permitido para el ERP: ${tp}`);
  return `<Criterio>${xmlEsc(criterio)}</Criterio><Sdtclientesnuevo>${VACIO_CLIENTE}</Sdtclientesnuevo>` +
    `<Clicvein>${parseInt(clicve, 10) || 0}</Clicvein><Placas></Placas><Sdtplacasosnuevo>${VACIO_PLACAS}</Sdtplacasosnuevo><Tp>${tp}</Tp>`;
}

const items = (xml, tag) => [...String(xml).matchAll(new RegExp(`<(?:\\w+:)?${tag.replace('.', '\\.')}>([\\s\\S]*?)</(?:\\w+:)?${tag.replace('.', '\\.')}>`, 'g'))].map(m => m[1]);
const de = (frag, n) => { const v = campo(frag, n); return v == null ? '' : v; };
const categoriaDeTexto = (s) => parseInt(String(s || '').trim(), 10) || 1;

function parsearAsesores(xml) {
  return items(xml, 'SDTasesorpiso.Item').map(f => ({ clave: parseInt(de(f, 'apisocve'), 10) || 0, nombre: de(f, 'apisonom') }))
    .filter(a => a.clave && a.nombre);
}

function parsearClientes(xml) {
  return items(xml, 'SDTClientesOS.Item').map(f => ({
    clave: parseInt(de(f, 'clicve'), 10) || 0, nombre: de(f, 'clinom'), razon: de(f, 'clirazons'), rfc: de(f, 'clirfc').toUpperCase(),
    regimen: [de(f, 'regimenclave'), de(f, 'regimennombre')].filter(Boolean).join(' - '),
    domicilio: [de(f, 'Domicilio'), de(f, 'Domicilio2')].filter(Boolean).join(' '), ciudad: de(f, 'Ciudad'), estado: de(f, 'EstadoNombre'),
    cp: de(f, 'CodigoPostal'), email: de(f, 'climail'), telefono: de(f, 'CliTel'),
    categoria: categoriaDeTexto(de(f, 'Categoria')), diasCredito: parseInt(de(f, 'DiasCredito'), 10) || 0, agente: de(f, 'AgeNom'),
  })).filter(c => c.clave > 0);
}

function parsearVehiculos(xml) {
  const vistos = new Set();
  return items(xml, 'sdtplacasos.Item').map(f => ({
    placas: de(f, 'autplac').toUpperCase().replace(/\s+/g, ''), marca: de(f, 'autmarca'), modelo: de(f, 'autmod'),
    anio: parseInt(de(f, 'autanio'), 10) || 0, color: de(f, 'autcolor'), serie: de(f, 'autserie'),
  })).filter(v => {
    if (v.placas.length < 5) return false;              // "SE / LLEVA LLANTAS SUELTAS" y capturas basura
    const k = [v.placas, v.marca, v.modelo, v.anio].join('|');
    if (vistos.has(k)) return false;
    vistos.add(k); return true;
  });
}

async function clientesOS(sucursalId, params) {
  return llamar(sucursalId, 'aclientesos', sobreClientesOS(params));
}

const asesoresPiso = (sucursalId) => cache.recordar(`erp:asesores:${sucursalId}`, 600,
  async () => parsearAsesores(await clientesOS(sucursalId, { tp: 'A', criterio: 'A' })));
const buscarClientesERP = (sucursalId, criterio) => {
  const q = String(criterio || '').trim().toUpperCase().slice(0, 60);
  if (q.length < 2) return Promise.resolve([]);
  return cache.recordar(`erp:cli:${sucursalId}:${q}`, 60, async () => parsearClientes(await clientesOS(sucursalId, { tp: 'C', criterio: q })).slice(0, 30));
};
const vehiculosCliente = (sucursalId, clave) => {
  const k = parseInt(clave, 10);
  if (!Number.isInteger(k) || k <= 0) return Promise.resolve([]);
  return cache.recordar(`erp:veh:${sucursalId}:${k}`, 300, async () => parsearVehiculos(await clientesOS(sucursalId, { tp: 'V', clicve: k })));
};

module.exports = { categoriaCliente, asesoresPiso, buscarClientesERP, vehiculosCliente, PERMITIDOS, TP_PERMITIDOS, urlDe,
  sobreClientesOS, parsearAsesores, parsearClientes, parsearVehiculos, categoriaDeTexto };

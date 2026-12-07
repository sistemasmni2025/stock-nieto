const express = require('express');
const erp = require('../erp');
const usuarios = require('../auth/usuarios');
const { buscarArticulos } = require('../articulos');
const cot = require('../cotizaciones');
const { sucursales } = require('../catalogos');
const { generarPdf } = require('../cotizacionPdf');
const { enviarCotizacion } = require('../correo');
const servicios = require('../servicios');
const { limitar } = require('../limite');

// Por asesor: evita que el remitente corporativo se use para envíos masivos.
const limiteCorreo = limitar({ max: 60, ventanaMin: 24 * 60, llave: (req) => 'u' + req.sesion.usuario.id, mensaje: 'Llegaste al límite de correos de hoy. Pide ayuda al administrador.' });

module.exports = ({ horaSync, fallo, requiereSesion }) => {
  const r = express.Router();
  const s = requiereSesion();
  const nombreSucursal = async (clave) => ((await sucursales()).find(s => s.clave === clave) || {}).nombre || clave;

  // Datos vivos para el PDF: asesor, marca, MSPN, foto y disponibilidad actual.
  async function extrasPdf(c) {
    const claves = c.lineas.filter(l => l.tipo !== 'servicio').map(l => l.clave).filter(Boolean);   // los servicios no son artículos
    const [asesor, arts, nombre] = await Promise.all([
      // Perfil completo del asesor (puesto, teléfono, extensión, celular, correo) para la firma del PDF.
      usuarios.porId(c.usuarioId).then(u => (u ? { nombreCompleto: u.nombreCompleto, puesto: u.puesto, telefono: u.telefono,
        extension: u.extension, celular: u.celular, correo: u.correo } : null)).catch(() => null),
      (claves.length ? buscarArticulos({ claves: claves.join(','), categ: c.categoria, cred: c.diasCredito, limit: 200 }) : Promise.resolve({ articulos: [] }))
        .catch(() => ({ articulos: [] })),
      nombreSucursal(c.sucursal),
    ]);
    const articulos = new Map(arts.articulos.map(a => [a.clave, {
      marca: a.marca.nombre, mspn: a.mspn, imagen: a.imagen, existenciaSucursal: a.existencias[c.sucursal] || 0, existenciaRed: a.totalRed,
    }]));
    return { nombreSucursal: nombre, asesor, articulos };
  }

  const sucActiva = (req) => req.sesion.sucursalId;
  const exigeSucursal = (req, res, next) => (sucActiva(req) ? next() : res.status(400).json({ error: 'Elige tu sucursal de trabajo' }));

  // Clientes y vehículos del ERP de la sucursal activa de la sesión.
  r.get('/erp/clientes', s, exigeSucursal, async (req, res) => {
    try { res.json({ clientes: await erp.buscarClientesERP(sucActiva(req), req.query.q) }); }
    catch (e) { console.error('[erp-clientes]', e.message); res.status(502).json({ error: 'No se pudo consultar el ERP de tu sucursal. Intenta de nuevo.' }); }
  });
  r.get('/erp/clientes/:clave/vehiculos', s, exigeSucursal, async (req, res) => {
    try { res.json({ vehiculos: await erp.vehiculosCliente(sucActiva(req), req.params.clave) }); }
    catch (e) { console.error('[erp-vehiculos]', e.message); res.status(502).json({ error: 'No se pudo consultar el ERP de tu sucursal. Intenta de nuevo.' }); }
  });

  // Catálogo de servicios con los precios de la sucursal activa.
  r.get('/servicios', s, exigeSucursal, async (req, res) => {
    try {
      const suc = (await sucursales()).find(x => x.id === sucActiva(req));
      res.json({ servicios: servicios.catalogo(suc ? suc.clave : '') });
    } catch (e) { fallo(res, e, 'servicios'); }
  });

  // Vista previa: calcula sin guardar (el navegador solo manda claves, cantidades y servicios libres).
  r.post('/cotizaciones/calcular', s, exigeSucursal, async (req, res) => {
    try {
      const b = req.body || {};
      const partidas = (Array.isArray(b.partidas) ? b.partidas : []).slice(0, 50).map(cot.limpiarPartida).filter(cot.partidaValida);
      const categoria = parseInt(b.categoria, 10) || 1;
      const diasCredito = cot.CREDITOS.includes(parseInt(b.diasCredito, 10)) ? parseInt(b.diasCredito, 10) : 0;
      const suc = (await sucursales()).find(x => x.id === sucActiva(req));
      res.json({ ...(await cot.calcular({ partidas, categoria, diasCredito, sucursal: suc ? suc.clave : '' })), sincronizado: horaSync() });
    } catch (e) { fallo(res, e, 'calcular'); }
  });

  const guardar = async (req, res, id) => {
    try {
      const { estado, ...resto } = await cot.guardar({ ...(req.body || {}), id }, req.sesion);
      res.status(estado).json(resto);
    } catch (e) { fallo(res, e, 'guardar-cotizacion'); }
  };
  r.post('/cotizaciones', s, (req, res) => guardar(req, res, null));
  r.put('/cotizaciones/:id', s, (req, res) => guardar(req, res, req.params.id));

  r.post('/cotizaciones/:id/descartar', s, async (req, res) => {
    try {
      const { estado, ...resto } = await cot.descartar(req.params.id, (req.body || {}).motivo, req.sesion);
      res.status(estado).json(resto);
    } catch (e) { fallo(res, e, 'descartar-cotizacion'); }
  });

  r.post('/cotizaciones/:id/autorizar', s, async (req, res) => {
    try { const { estado, ...resto } = await cot.autorizar(req.params.id, req.sesion); res.status(estado).json(resto); }
    catch (e) { fallo(res, e, 'autorizar'); }
  });

  r.get('/cotizaciones', s, async (req, res) => {
    try { res.json({ cotizaciones: await cot.listar(req.query, req.sesion) }); } catch (e) { fallo(res, e, 'listar-cotizaciones'); }
  });

  r.get('/cotizaciones/:id', s, async (req, res) => {
    try { const c = await cot.obtener(req.params.id, req.sesion); c ? res.json(c) : res.status(404).json({ error: 'La cotización no existe' }); }
    catch (e) { fallo(res, e, 'cotizacion'); }
  });

  r.get('/cotizaciones/:id/pdf', s, async (req, res) => {
    try {
      const c = await cot.obtener(req.params.id, req.sesion);
      if (!c) return res.status(404).json({ error: 'La cotización no existe' });
      const pdf = await generarPdf(c, await extrasPdf(c));
      res.set('Content-Type', 'application/pdf');
      res.set('Content-Disposition', `inline; filename="${c.folio}.pdf"`);
      res.send(pdf);
    } catch (e) { fallo(res, e, 'pdf-cotizacion'); }
  });

  r.post('/cotizaciones/:id/correo', s, limiteCorreo, async (req, res) => {
    try {
      const c = await cot.obtener(req.params.id, req.sesion);
      if (!c) return res.status(404).json({ error: 'La cotización no existe' });
      // El gerente ve y autoriza cotizaciones ajenas, pero solo su dueño (o el admin) las envía al cliente.
      if (!cot.puedeEditar(c, req.sesion)) return res.status(403).json({ error: 'Solo quien la hizo puede enviarla al cliente' });
      const para = String((req.body || {}).para || c.cliente.email || '').trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) return res.status(400).json({ error: 'Escribe un correo válido' });
      if (c.auditoria.especiales && !c.auditoria.autorizada) {
        return res.status(409).json({ error: 'Esta cotización tiene condiciones especiales y aún no está autorizada; no se puede enviar al cliente.' });
      }
      const pdf = await generarPdf(c, await extrasPdf(c));
      const r2 = await enviarCotizacion({ para, cotizacion: c, pdf, nota: String((req.body || {}).nota || '').slice(0, 500) });
      await cot.marcarEnviada(c.id);
      console.log(`[correo] cotización ${c.folio} enviada por ${req.sesion.usuario.clave} a ${para}`);
      res.json(r2);
    } catch (e) {
      if (e.estado) return res.status(e.estado).json({ error: e.message });
      fallo(res, e, 'correo-cotizacion');
    }
  });
  return r;
};

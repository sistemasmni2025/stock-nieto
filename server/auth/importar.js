/**
 * Copia ÚNICA de los usuarios de la app de servicio (sin contraseñas).
 * Empareja sucursales por host del ERP o nombre, y valida la clave de piso
 * contra los asesores del ERP (aclientesos Tp A, solo lectura).
 */
const fs = require('fs');
const config = require('../config');
const erp = require('../erp');
const usuarios = require('./usuarios');
const { sucursales } = require('../catalogos');

const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function mapaHosts() {
  const h = JSON.parse(fs.readFileSync(config.WS_HOSTS_FILE, 'utf8')).sucursales || {};
  const m = {};
  for (const [id, servicios] of Object.entries(h)) {
    if (!servicios.acategoriacliente) continue;          // solo sucursales con ERP de clientes
    const host = (servicios.acategoriacliente.match(/^https?:\/\/([^:/]+)/) || [])[1];
    if (host) m[host.toLowerCase()] = Number(id);
  }
  return m;
}

function emparejarSucursal(a = {}, mapa, lista) {
  for (const k of [a.dns, a.ip]) if (k && mapa[String(k).toLowerCase()]) return mapa[String(k).toLowerCase()];
  const c = norm(a.clave);   // SucursalClave de la app
  const porClave = c && lista.find(x => norm(x.clave) === c);
  if (porClave) return porClave.id;
  const n = norm(a.nombre);
  if (!n) return 0;
  // Un nombre vacío en la lista no debe emparejar con todo (n.includes('') es siempre true).
  const s = lista.find(x => (norm(x.nombre) && (norm(x.nombre) === n || n.includes(norm(x.nombre)))) || norm(x.clave) === n);
  return s ? s.id : 0;
}

// deps: inyección para pruebas. Por defecto, los módulos reales.
async function importar(lista, { adminId = 0, validarPiso = true, deps = {} } = {}) {
  const d = { asesoresPiso: erp.asesoresPiso, crearUsuario: usuarios.crearUsuario, sucursales, mapa: null, ...deps };
  const mapa = d.mapa || mapaHosts();
  const todas = await d.sucursales();
  const res = { creados: 0, existentes: 0, inactivos: 0, sinSucursal: [], clavePisoInvalida: [], pisoNoVerificado: [], rechazados: [] };
  const pisos = {};   // sucursalId -> asesores del ERP, o null si la consulta falló
  for (const x of Array.isArray(lista) ? lista : []) {
    // Activo: 'A' (valor por omisión de la columna) o '1' (como lo guarda la app en la práctica).
    if (!['A', '1'].includes(String(x.estatus ?? 'A').toUpperCase())) { res.inactivos++; continue; }
    const sucs = [...new Set((x.sucursales || []).map(a => emparejarSucursal(a, mapa, todas)).filter(Boolean))];
    if (!sucs.length) res.sinSucursal.push(String(x.clave));
    const clavePiso = parseInt(x.clavePiso, 10) || null;
    if (validarPiso && clavePiso) {
      for (const id of sucs) {
        if (!(id in pisos)) pisos[id] = await d.asesoresPiso(id).catch(() => null);
        if (pisos[id] === null) {
          // Caída del ERP: no es una clave inválida; queda como no verificada.
          if (!res.pisoNoVerificado.includes(id)) res.pisoNoVerificado.push(id);
          continue;
        }
        if (!pisos[id].some(a => a.clave === clavePiso)) res.clavePisoInvalida.push({ clave: x.clave, sucursalId: id, clavePiso });
      }
    }
    const r = await d.crearUsuario({
      clave: x.clave, nombre: x.nombre, apellidos: x.apellidos, correo: x.correo, rol: 'asesor',
      sucursales: sucs.map(id => ({ sucursalId: id, clavePiso })),
    }, adminId, 'app');
    if (r.estado === 201) res.creados++;
    else if (r.estado === 409) res.existentes++;
    else if (r.estado === 400) res.rechazados.push({ clave: String(x.clave), errores: r.errores });
  }
  return res;
}

module.exports = { importar, emparejarSucursal, mapaHosts };

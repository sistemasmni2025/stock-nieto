# Login con roles + Cotizador fase 2 — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que Mostrador y Cotización exijan sesión con roles (asesor, gerente, admin) y sesión única por usuario, y que el cotizador use asesores, clientes y vehículos reales del ERP de la sucursal, con accesorios y servicios.

**Architecture:** Login propio en la base local `stock_nieto_local` (tablas `sn_usuario`, `sn_usuario_sucursal`, `sn_sesion`, `sn_bitacora_acceso`), cookie HttpOnly con token aleatorio cuyo hash vive en la base, y middleware Express que carga la sesión y protege rutas por rol. El ERP se consulta con `aclientesos` en modo solo lectura (Tp A, C, V) con candado en `server/erp.js`. El cotizador toma usuario, sucursal y clave de asesor de piso de la sesión.

**Tech Stack:** Node 20, Express 5, mysql2 (MySQL 8.0 local), `bcryptjs@2.4.3` (nueva dependencia), node:test; React 19 + Vite 7.

**Specs:**
- `docs/superpowers/specs/2026-10-19-login-roles-design.md` (Parte A)
- `docs/superpowers/specs/2026-10-15-cotizador-fase2-design.md` (Parte B)

## Global Constraints

- REGLA DE ORO: producción (`existencias`) es solo lectura. Toda escritura va a `stock_nieto_local` vía `db.escribirLocal()`.
- **No hacer `git commit` ni `git push`** hasta que el usuario lo indique. Los pasos "Revisión" reemplazan al commit: correr pruebas y dejar el árbol listo.
- ERP: solo `acategoriacliente` y `aclientesos` con `Tp` ∈ {`A`,`C`,`V`}. Prohibidos `aoventa`, `awsoservicio`, `awspv` y `Tp` `P`/`N`/cualquier otro.
- Solo se consulta el ERP de la sucursal activa de quien cotiza. Sin respaldo a Celaya para `aclientesos`.
- Contraseñas: bcrypt costo 12, mínimo 8 caracteres, nunca se devuelven ni se registran. Temporal visible solo en la respuesta que la crea.
- Bloqueo: 5 intentos fallidos seguidos → 15 minutos.
- Sesión: cookie `sn_sesion` (HttpOnly, SameSite=Lax, Path=/, `Secure` si `COOKIE_SEGURA=on`), inactividad `SESION_INACTIVIDAD_MIN` (default 30), una sola sesión activa por usuario.
- Peticiones que modifican (`POST/PUT/PATCH/DELETE` bajo `/api`) exigen encabezado `X-Stock-Nieto: 1`.
- Público sin sesión (igual que GeneXus): catálogos, artículos, detalle, ficha, campaña, Excel, imágenes, ventas caídas.
- Textos de interfaz en español de México, sin mayúsculas sostenidas en etiquetas.
- El frontend se compila con `cd frontend && npx vite build`; el servidor sirve `frontend/dist` en `http://localhost:4100`.
- Pruebas: `npm test` desde la raíz (node:test). Las que necesitan base usan `oSaltar` (se saltan si no hay conexión).

## Mapa de archivos

**Parte A — Login**
- Create `server/scripts/migrar.js` — crea/actualiza tablas locales de forma idempotente (MySQL 8 no tiene `ADD COLUMN IF NOT EXISTS`).
- Create `server/auth/contrasenas.js` — hash, verificación, reglas, temporal.
- Create `server/auth/sesiones.js` — crear/validar/cerrar sesiones con sesión única e inactividad.
- Create `server/auth/usuarios.js` — usuarios, sucursales, login con bloqueo, bitácora, administración, perfil.
- Create `server/auth/middleware.js` — cookie, `cargarSesion`, `requiereSesion`, `exigeEncabezado`.
- Create `server/rutas/auth.js`, `server/rutas/usuarios.js`.
- Create `server/auth/importar.js`, `server/scripts/importar-usuarios.js`.
- Modify `server/index.js`, `server/config.js`, `server/rutas/cotizador.js`, `server/rutas/ventasCaidas.js`, `server/ventasCaidas.js`, `sql/stock_nieto_local.sql`, `package.json`.
- Create tests `server/test/contrasenas.test.js`, `server/test/sesiones.test.js`, `server/test/auth-http.test.js`, `server/test/importar.test.js`.
- Frontend: create `frontend/src/sesion.jsx`, `frontend/src/components/Login.jsx`, `frontend/src/components/Usuarios.jsx`, `frontend/src/components/MiPerfil.jsx`; modify `api.js`, `App.jsx`, `Encabezado.jsx`, `VentaCaida.jsx`, `index.css`.

**Parte B — Cotizador fase 2**
- Modify `server/erp.js` (aclientesos con candado y parsers), create `server/test/erp.test.js`.
- Modify `server/cotizaciones.js`, `server/rutas/cotizador.js`, `server/cotizacionPdf.js`, `server/textos-cotizacion.js`, `server/catalogos.js`, `server/test/cotizaciones.test.js`.
- Frontend: modify `cotizacionEstado.js`, `components/Cotizador.jsx`, `components/MisCotizaciones.jsx`, `api.js`, `index.css`.

Orden: Task 1 → 13. La Parte B depende de la A (sesión) y la importación (Task 7) depende del ERP (Task 2).

---

## Parte A — Login, roles y sesión única

### Task 1: Tablas locales y migración idempotente

**Files:**
- Create: `server/scripts/migrar.js`
- Modify: `sql/stock_nieto_local.sql` (documentación del esquema), `package.json` (script `migrar`, dependencia), `server/config.js`

**Interfaces:**
- Produces: tablas `sn_usuario`, `sn_usuario_sucursal`, `sn_sesion`, `sn_bitacora_acceso`; columnas nuevas de `sn_cotizacion`/`sn_cotizacion_detalle` (las usa Task 10). `config.SESION_INACTIVIDAD_MIN` (number), `config.COOKIE_SEGURA` (boolean).

- [ ] **Step 1: Instalar bcryptjs**

Run: `npm install bcryptjs@2.4.3`
Expected: `package.json` incluye `"bcryptjs": "^2.4.3"`.

- [ ] **Step 2: Configuración**

En `server/config.js`, dentro del objeto exportado, después de `MAIL_REAL`:

```js
  SESION_INACTIVIDAD_MIN: Number(valor('SESION_INACTIVIDAD_MIN', 30)) || 30,
  COOKIE_SEGURA: String(valor('COOKIE_SEGURA', 'off')).toLowerCase() === 'on',
```

Agregar a `.env.example`:

```
# Sesión
SESION_INACTIVIDAD_MIN=30
COOKIE_SEGURA=off
```

- [ ] **Step 3: Escribir `server/scripts/migrar.js`**

```js
/**
 * Migración idempotente de la base LOCAL (stock_nieto_local). Nunca toca producción.
 * Uso: npm run migrar
 */
const db = require('../db');

const TABLAS = [
  `CREATE TABLE IF NOT EXISTS sn_usuario (
     id INT AUTO_INCREMENT PRIMARY KEY,
     clave VARCHAR(30) NOT NULL,
     nombre VARCHAR(60) NOT NULL,
     apellidos VARCHAR(60) NOT NULL DEFAULT '',
     correo VARCHAR(120) NOT NULL DEFAULT '',
     rol VARCHAR(10) NOT NULL DEFAULT 'asesor',
     activo TINYINT NOT NULL DEFAULT 1,
     password_hash VARCHAR(100) NULL,
     debe_cambiar TINYINT NOT NULL DEFAULT 1,
     intentos_fallidos SMALLINT NOT NULL DEFAULT 0,
     bloqueado_hasta DATETIME NULL,
     origen VARCHAR(10) NOT NULL DEFAULT 'manual',
     puesto VARCHAR(60) NOT NULL DEFAULT 'Asesor de servicio',
     telefono VARCHAR(25) NOT NULL DEFAULT '',
     extension VARCHAR(10) NOT NULL DEFAULT '',
     celular VARCHAR(25) NOT NULL DEFAULT '',
     creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     actualizado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
     UNIQUE KEY uq_sn_usuario_clave (clave)
   )`,
  `CREATE TABLE IF NOT EXISTS sn_usuario_sucursal (
     usuario_id INT NOT NULL,
     sucursal_id SMALLINT NOT NULL,
     clave_piso SMALLINT NULL,
     PRIMARY KEY (usuario_id, sucursal_id)
   )`,
  `CREATE TABLE IF NOT EXISTS sn_sesion (
     id INT AUTO_INCREMENT PRIMARY KEY,
     token_hash CHAR(64) NOT NULL,
     usuario_id INT NOT NULL,
     sucursal_id SMALLINT NOT NULL DEFAULT 0,
     activa TINYINT NOT NULL DEFAULT 1,
     motivo_cierre VARCHAR(20) NOT NULL DEFAULT '',
     creada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     ultimo_uso DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     ip VARCHAR(45) NOT NULL DEFAULT '',
     agente VARCHAR(200) NOT NULL DEFAULT '',
     UNIQUE KEY uq_sn_sesion_token (token_hash),
     KEY (usuario_id, activa)
   )`,
  `CREATE TABLE IF NOT EXISTS sn_bitacora_acceso (
     id INT AUTO_INCREMENT PRIMARY KEY,
     usuario_id INT NULL,
     clave VARCHAR(30) NOT NULL DEFAULT '',
     evento VARCHAR(20) NOT NULL,
     detalle VARCHAR(200) NOT NULL DEFAULT '',
     ip VARCHAR(45) NOT NULL DEFAULT '',
     agente VARCHAR(200) NOT NULL DEFAULT '',
     fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
     KEY (usuario_id, fecha), KEY (fecha)
   )`,
];

// Columnas agregadas a tablas existentes: [tabla, columna, definición].
const COLUMNAS = [
  ['sn_cotizacion', 'usuario_id', 'INT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'asesor_clave_piso', 'SMALLINT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'asesor_nombre', "VARCHAR(90) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'cliente_razon', "VARCHAR(150) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_placas', "VARCHAR(15) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_marca', "VARCHAR(50) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_modelo', "VARCHAR(60) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_anio', 'SMALLINT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'veh_color', "VARCHAR(30) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'veh_km', 'INT NULL'],
  ['sn_cotizacion', 'observaciones', "VARCHAR(500) NOT NULL DEFAULT ''"],
  ['sn_cotizacion', 'autorizo_usuario_id', 'INT NOT NULL DEFAULT 0'],
  ['sn_cotizacion', 'autorizada_en', 'DATETIME NULL'],
  ['sn_cotizacion_detalle', 'tipo', "VARCHAR(10) NOT NULL DEFAULT 'llanta'"],
];
// Cambios de tipo (siempre seguros de repetir).
const AJUSTES = [
  'ALTER TABLE sn_cotizacion_detalle MODIFY descripcion VARCHAR(100) NOT NULL',
];

async function existeTabla(t) {
  const r = await db.escribirLocal('SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', [t]);
  return Number(r[0].n) > 0;
}
async function existeColumna(t, c) {
  const r = await db.escribirLocal('SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [t, c]);
  return Number(r[0].n) > 0;
}

async function migrar({ log = console.log } = {}) {
  for (const sql of TABLAS) await db.escribirLocal(sql);
  for (const [t, c, def] of COLUMNAS) {
    if (!(await existeTabla(t))) { log(`(omitida) ${t} no existe`); continue; }
    if (!(await existeColumna(t, c))) { await db.escribirLocal(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); log(`+ ${t}.${c}`); }
  }
  for (const sql of AJUSTES) await db.escribirLocal(sql);
  log('Migración local lista.');
}

if (require.main === module) {
  migrar().then(() => db.cerrar()).catch(e => { console.error(e.message); db.cerrar(); process.exit(1); });
}
module.exports = { migrar };
```

- [ ] **Step 4: Script npm y documentación del esquema**

En `package.json` → `scripts`: `"migrar": "node server/scripts/migrar.js"`.
Al final de `sql/stock_nieto_local.sql` agregar el comentario:

```sql
-- Login, sesiones y columnas de cotizador fase 2: las crea `npm run migrar`
-- (server/scripts/migrar.js), de forma idempotente.
```

- [ ] **Step 5: Correr la migración dos veces**

Run: `npm run migrar` y otra vez `npm run migrar`
Expected: la primera lista columnas `+ sn_cotizacion.usuario_id` … ; la segunda solo "Migración local lista." sin errores.

- [ ] **Step 6: Revisión**

Run: `npm test` → Expected: todas pasan (60).

---

### Task 2: ERP `aclientesos` solo lectura (A, C, V)

**Files:**
- Modify: `server/erp.js`
- Create: `server/test/erp.test.js`
- Modify: `server/test/cotizaciones.test.js` (prueba de lista blanca)

**Interfaces:**
- Produces (en `require('./erp')`):
  - `asesoresPiso(sucursalId: number) → Promise<Array<{clave:number, nombre:string}>>`
  - `buscarClientesERP(sucursalId: number, criterio: string) → Promise<Array<{clave:number, nombre:string, razon:string, rfc:string, regimen:string, domicilio:string, ciudad:string, estado:string, cp:string, email:string, telefono:string, categoria:number, diasCredito:number, agente:string}>>`
  - `vehiculosCliente(sucursalId: number, clave: number) → Promise<Array<{placas:string, marca:string, modelo:string, anio:number, color:string, serie:string}>>`
  - Para pruebas: `parsearAsesores(xml)`, `parsearClientes(xml)`, `parsearVehiculos(xml)`, `categoriaDeTexto(s)`, `sobreClientesOS({tp, criterio, clicve})`, `TP_PERMITIDOS`.

- [ ] **Step 1: Pruebas que fallan** (`server/test/erp.test.js`)

```js
const { test } = require('node:test');
const assert = require('node:assert');
const erp = require('../erp');

const XML_A = '<x><Sdtasesorpiso><SDTasesorpiso.Item><apisocve>19</apisocve><apisonom>JUAN CAMPANUR SANCHEZ</apisonom></SDTasesorpiso.Item>' +
  '<SDTasesorpiso.Item><apisocve>28</apisocve><apisonom>CHRISTIAN TOVAR RAMIREZ</apisonom></SDTasesorpiso.Item></Sdtasesorpiso></x>';
const XML_C = '<x><SDTClientesOS.Item><clicve>28290</clicve><clinom>SAGARPA</clinom><clirazons>SAGARPA</clirazons><clirfc>SAG010711M59</clirfc>' +
  '<Categoria>        21 LICITACIONES NIVEL2</Categoria><DiasCredito>30</DiasCredito><climail>a@b.mx</climail><CliTel>461</CliTel><AgeNom>X</AgeNom></SDTClientesOS.Item></x>';
const XML_V = '<x><sdtplacasos.Item><autplac>GMT6637</autplac><autmarca>VW</autmarca><autmod>POINTER</autmod><autanio>2004</autanio><autcolor>BLANCO</autcolor></sdtplacasos.Item>' +
  '<sdtplacasos.Item><autplac>GMT6637 </autplac><autmarca>VW</autmarca><autmod>POINTER</autmod><autanio>2004</autanio><autcolor>BLANCO</autcolor></sdtplacasos.Item>' +
  '<sdtplacasos.Item><autplac>SE</autplac><autmarca>LLEVA</autmarca><autmod>LLANTAS</autmod><autanio>0</autanio><autcolor>SUELTAS</autcolor></sdtplacasos.Item></x>';

test('solo Tp A, C y V salen al ERP', () => {
  assert.deepStrictEqual(erp.TP_PERMITIDOS, ['A', 'C', 'V']);
  for (const tp of ['P', 'N', 'X', '', 'a']) assert.throws(() => erp.sobreClientesOS({ tp }), /no permitido/);
  assert.match(erp.sobreClientesOS({ tp: 'C', criterio: 'SAG<' }), /<Criterio>SAG&lt;<\/Criterio>/);
});

test('aoventa, awsoservicio y awspv siguen prohibidos', () => {
  for (const s of ['aoventa', 'awsoservicio', 'awspv']) assert.throws(() => erp.urlDe(3, s), /no permitido/);
});

test('parsea asesores de piso', () => {
  assert.deepStrictEqual(erp.parsearAsesores(XML_A), [{ clave: 19, nombre: 'JUAN CAMPANUR SANCHEZ' }, { clave: 28, nombre: 'CHRISTIAN TOVAR RAMIREZ' }]);
});

test('parsea clientes y toma la categoría del texto', () => {
  const [c] = erp.parsearClientes(XML_C);
  assert.strictEqual(c.clave, 28290);
  assert.strictEqual(c.categoria, 21);
  assert.strictEqual(c.diasCredito, 30);
  assert.strictEqual(c.email, 'a@b.mx');
  assert.strictEqual(erp.categoriaDeTexto('         1 PISO'), 1);
  assert.strictEqual(erp.categoriaDeTexto(''), 1);
});

test('vehículos sin repetidos ni basura', () => {
  assert.deepStrictEqual(erp.parsearVehiculos(XML_V), [{ placas: 'GMT6637', marca: 'VW', modelo: 'POINTER', anio: 2004, color: 'BLANCO', serie: '' }]);
});
```

- [ ] **Step 2: Correr y ver que fallan**

Run: `node --test server/test/erp.test.js`
Expected: FAIL (`erp.TP_PERMITIDOS` undefined).

- [ ] **Step 3: Implementar en `server/erp.js`**

Cambiar el encabezado y `PERMITIDOS`:

```js
/**
 * ERP (web services GeneXus por sucursal). SOLO servicios de consulta.
 *
 * Lista blanca: cualquier servicio que no esté aquí se rechaza. `aoventa`,
 * `awsoservicio` (crean órdenes) y `awspv` NO están y no deben agregarse sin
 * autorización explícita.
 *
 *   acategoriacliente: Clicve → Categncve, Clidcred, Agecve, Agenom, Agecorreo
 *   aclientesos: SOLO Tp A (asesores de piso), C (buscar clientes), V (vehículos).
 *     Tp P (alta de vehículo) y N (alta de cliente) ESCRIBEN y están prohibidos.
 */
const PERMITIDOS = {
  acategoriacliente: { objeto: 'CategoriaCliente', accion: 'MultiJavaaction/ACATEGORIACLIENTE.Execute' },
  aclientesos: { objeto: 'ClientesOS', accion: 'MultiJavaaction/ACLIENTESOS.Execute' },
};
const TP_PERMITIDOS = ['A', 'C', 'V'];
```

Reemplazar `urlDe` para que `aclientesos` use el host de `acategoriacliente` de la misma sucursal y no tenga respaldo a Celaya:

```js
function urlDe(sucursalId, servicio) {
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
  // La sucursal pedida; si no tiene el servicio, Celaya (3), donde viven los clientes.
  return propia[servicio] || (s['3'] && s['3'][servicio]) || null;
}
```

Agregar debajo de `categoriaCliente`:

```js
const VACIO_CLIENTE = ['clicve', 'clinom', 'clirazons', 'regimenclave', 'regimennombre', 'clirfc', 'Domicilio', 'Domicilio2', 'Ciudad',
  'Estadoclave', 'EstadoNombre', 'CodigoPostal', 'Categoria', 'DiasCredito', 'Climail', 'CliTel']
  .map(n => `<${n}>${['clicve', 'Estadoclave', 'DiasCredito'].includes(n) ? 0 : ''}</${n}>`).join('');
const VACIO_PLACAS = ['autplac', 'autmarca', 'autmod', 'autanio', 'autcolor', 'autmotor', 'autserie']
  .map(n => `<${n}>${n === 'autanio' ? 0 : ''}</${n}>`).join('');

/** Cuerpo de ClientesOS.Execute. Candado: solo Tp A, C o V. */
function sobreClientesOS({ tp, criterio = '', clicve = 0 } = {}) {
  if (!TP_PERMITIDOS.includes(tp)) throw new Error(`Operación del ERP no permitida: Tp=${tp}`);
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
```

Y el export:

```js
module.exports = { categoriaCliente, asesoresPiso, buscarClientesERP, vehiculosCliente, PERMITIDOS, TP_PERMITIDOS, urlDe,
  sobreClientesOS, parsearAsesores, parsearClientes, parsearVehiculos, categoriaDeTexto };
```

- [ ] **Step 4: Actualizar la prueba vieja de lista blanca** (`server/test/cotizaciones.test.js`)

```js
test('el ERP solo acepta servicios de consulta', () => {
  assert.throws(() => erp.urlDe(2, 'aoventa'), /no permitido/);
  assert.deepStrictEqual(Object.keys(erp.PERMITIDOS), ['acategoriacliente', 'aclientesos']);
});
```

- [ ] **Step 5: Correr pruebas**

Run: `node --test server/test/erp.test.js server/test/cotizaciones.test.js`
Expected: PASS.

- [ ] **Step 6: Prueba real de solo lectura (red interna)**

Run: `node -e "require('./server/erp').asesoresPiso(3).then(a=>{console.log(a);process.exit(0)})"`
Expected: incluye `{ clave: 28, nombre: 'CHRISTIAN TOVAR RAMIREZ' }`.

- [ ] **Step 7: Revisión** — `npm test` pasa.

---

### Task 3: Contraseñas

**Files:**
- Create: `server/auth/contrasenas.js`
- Test: `server/test/contrasenas.test.js`

**Interfaces:**
- Produces: `hashear(p: string) → Promise<string>`, `verificar(p: string, hash: string|null) → Promise<boolean>`, `validarNueva(nueva: string, clave: string) → string|null` (mensaje de error o null), `generarTemporal() → string` (10 caracteres), `MIN_LARGO = 8`.

- [ ] **Step 1: Pruebas que fallan**

```js
const { test } = require('node:test');
const assert = require('node:assert');
const c = require('../auth/contrasenas');

test('hash y verificación bcrypt', async () => {
  const h = await c.hashear('Llantas2026');
  assert.match(h, /^\$2[aby]\$12\$/);
  assert.strictEqual(await c.verificar('Llantas2026', h), true);
  assert.strictEqual(await c.verificar('otra', h), false);
  assert.strictEqual(await c.verificar('x', null), false);
});

test('reglas de contraseña nueva', () => {
  assert.match(c.validarNueva('corta', 'JPEREZ'), /8 caracteres/);
  assert.match(c.validarNueva('jperez123', 'JPEREZ'), /tu usuario/);
  assert.strictEqual(c.validarNueva('Nieto.2026', 'JPEREZ'), null);
});

test('temporal de 10 caracteres sin ambiguos', () => {
  const t = c.generarTemporal();
  assert.strictEqual(t.length, 10);
  assert.doesNotMatch(t, /[0O1lI]/);
  assert.notStrictEqual(t, c.generarTemporal());
});
```

- [ ] **Step 2: Correr** — `node --test server/test/contrasenas.test.js` → FAIL (módulo no existe).

- [ ] **Step 3: Implementar**

```js
/** Contraseñas: bcrypt costo 12. Nunca se guardan ni se devuelven en claro. */
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const COSTO = 12;
const MIN_LARGO = 8;
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

const hashear = (p) => bcrypt.hash(String(p), COSTO);
const verificar = async (p, hash) => (hash ? bcrypt.compare(String(p || ''), hash) : false);

function validarNueva(nueva, clave) {
  const p = String(nueva || '');
  if (p.length < MIN_LARGO) return `La contraseña debe tener al menos ${MIN_LARGO} caracteres`;
  if (p.length > 72) return 'La contraseña es demasiado larga';
  const k = String(clave || '').toLowerCase();
  if (k && p.toLowerCase().includes(k)) return 'La contraseña no puede contener tu usuario';
  return null;
}

function generarTemporal() {
  const b = crypto.randomBytes(10);
  return [...b].map(x => ALFABETO[x % ALFABETO.length]).join('');
}

module.exports = { hashear, verificar, validarNueva, generarTemporal, MIN_LARGO };
```

- [ ] **Step 4: Correr** — PASS.
- [ ] **Step 5: Revisión** — `npm test` pasa.

---

### Task 4: Sesiones (sesión única + inactividad)

**Files:**
- Create: `server/auth/sesiones.js`
- Test: `server/test/sesiones.test.js`

**Interfaces:**
- Consumes: `db.escribirLocal`, `config.SESION_INACTIVIDAD_MIN`, tablas de Task 1.
- Produces:
  - `crear({usuarioId, sucursalId, ip, agente}) → Promise<{token: string, reemplazada: boolean}>`
  - `validar(token) → Promise<{sesionId, usuarioId, sucursalId} | {motivo: 'sin_sesion'|'otra_sesion'|'expirada'|'logout'|'reset_admin'|'desactivado'}>`
  - `cerrar(token, motivo='logout') → Promise<void>`
  - `cerrarDeUsuario(usuarioId, motivo) → Promise<void>`
  - `cambiarSucursal(token, sucursalId) → Promise<void>`
  - `hashToken(token) → string`

- [ ] **Step 1: Pruebas que fallan**

```js
const { test, after, before } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const s = require('../auth/sesiones');
const { migrar } = require('../scripts/migrar');

let ok = true;
const UID = 999001;
before(async () => { try { await migrar({ log: () => {} }); } catch { ok = false; } });
after(async () => { if (ok) await db.escribirLocal('DELETE FROM sn_sesion WHERE usuario_id = ?', [UID]); await db.cerrar(); });

test('una sola sesión activa: la segunda cierra la primera', async (t) => {
  if (!ok) return t.skip('sin base local');
  const a = await s.crear({ usuarioId: UID, sucursalId: 3, ip: '1.1.1.1', agente: 'A' });
  const v1 = await s.validar(a.token);
  assert.strictEqual(v1.usuarioId, UID);
  const b = await s.crear({ usuarioId: UID, sucursalId: 3, ip: '2.2.2.2', agente: 'B' });
  assert.strictEqual(b.reemplazada, true);
  assert.deepStrictEqual(await s.validar(a.token), { motivo: 'otra_sesion' });
  assert.strictEqual((await s.validar(b.token)).usuarioId, UID);
});

test('token desconocido o vacío', async (t) => {
  if (!ok) return t.skip('sin base local');
  assert.deepStrictEqual(await s.validar(''), { motivo: 'sin_sesion' });
  assert.deepStrictEqual(await s.validar('no-existe'), { motivo: 'sin_sesion' });
});

test('inactividad la cierra', async (t) => {
  if (!ok) return t.skip('sin base local');
  const a = await s.crear({ usuarioId: UID, sucursalId: 3 });
  await db.escribirLocal('UPDATE sn_sesion SET ultimo_uso = NOW() - INTERVAL 31 MINUTE WHERE token_hash = ?', [s.hashToken(a.token)]);
  assert.deepStrictEqual(await s.validar(a.token), { motivo: 'expirada' });
});

test('logout', async (t) => {
  if (!ok) return t.skip('sin base local');
  const a = await s.crear({ usuarioId: UID, sucursalId: 3 });
  await s.cerrar(a.token);
  assert.deepStrictEqual(await s.validar(a.token), { motivo: 'logout' });
});
```

- [ ] **Step 2: Correr** — FAIL.

- [ ] **Step 3: Implementar**

```js
/**
 * Sesiones: token aleatorio (cookie) cuyo SHA-256 vive en sn_sesion.
 * Una sola sesión activa por usuario; cierre por inactividad.
 * Las cerradas se conservan para decirle al dispositivo anterior por qué.
 */
const crypto = require('crypto');
const db = require('../db');
const config = require('../config');

const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');
const txt = (v, n) => String(v == null ? '' : v).slice(0, n);

async function crear({ usuarioId, sucursalId = 0, ip = '', agente = '' }) {
  const r = await db.escribirLocal(
    "UPDATE sn_sesion SET activa = 0, motivo_cierre = 'otra_sesion' WHERE usuario_id = ? AND activa = 1", [usuarioId]);
  const token = crypto.randomBytes(32).toString('base64url');
  await db.escribirLocal(
    'INSERT INTO sn_sesion (token_hash, usuario_id, sucursal_id, ip, agente) VALUES (?, ?, ?, ?, ?)',
    [hashToken(token), usuarioId, Number(sucursalId) || 0, txt(ip, 45), txt(agente, 200)]);
  return { token, reemplazada: r.affectedRows > 0 };
}

async function validar(token) {
  if (!token) return { motivo: 'sin_sesion' };
  const [f] = await db.escribirLocal(
    `SELECT id, usuario_id, sucursal_id, activa, motivo_cierre,
            TIMESTAMPDIFF(SECOND, ultimo_uso, NOW()) AS inactivo
     FROM sn_sesion WHERE token_hash = ?`, [hashToken(token)]);
  if (!f) return { motivo: 'sin_sesion' };
  if (!f.activa) return { motivo: f.motivo_cierre || 'sin_sesion' };
  if (Number(f.inactivo) > config.SESION_INACTIVIDAD_MIN * 60) {
    await db.escribirLocal("UPDATE sn_sesion SET activa = 0, motivo_cierre = 'expirada' WHERE id = ?", [f.id]);
    return { motivo: 'expirada' };
  }
  if (Number(f.inactivo) > 30) await db.escribirLocal('UPDATE sn_sesion SET ultimo_uso = NOW() WHERE id = ?', [f.id]);
  return { sesionId: f.id, usuarioId: f.usuario_id, sucursalId: f.sucursal_id };
}

async function cerrar(token, motivo = 'logout') {
  if (!token) return;
  await db.escribirLocal('UPDATE sn_sesion SET activa = 0, motivo_cierre = ? WHERE token_hash = ? AND activa = 1', [motivo, hashToken(token)]);
}

async function cerrarDeUsuario(usuarioId, motivo) {
  await db.escribirLocal('UPDATE sn_sesion SET activa = 0, motivo_cierre = ? WHERE usuario_id = ? AND activa = 1', [motivo, usuarioId]);
}

async function cambiarSucursal(token, sucursalId) {
  await db.escribirLocal('UPDATE sn_sesion SET sucursal_id = ? WHERE token_hash = ? AND activa = 1', [Number(sucursalId) || 0, hashToken(token)]);
}

module.exports = { crear, validar, cerrar, cerrarDeUsuario, cambiarSucursal, hashToken };
```

- [ ] **Step 4: Correr** — PASS.
- [ ] **Step 5: Revisión** — `npm test` pasa.

---

### Task 5: Usuarios, login con bloqueo y bitácora

**Files:**
- Create: `server/auth/usuarios.js`
- Test: se cubre en `server/test/auth-http.test.js` (Task 6) y aquí con pruebas directas.
- Create: `server/test/usuarios.test.js`

**Interfaces:**
- Consumes: `contrasenas.*`, `sesiones.*`, `db.escribirLocal`.
- Produces:
  - `ROLES = ['asesor','gerente','admin']`
  - `porId(id) → Promise<UsuarioPublico|null>`; `UsuarioPublico = {id, clave, nombre, apellidos, nombreCompleto, correo, rol, activo, debeCambiar, puesto, telefono, extension, celular, sucursales: Array<{sucursalId, clavePiso}>}` (sin hash).
  - `iniciarSesion({clave, password, ip, agente}) → Promise<{estado:number, error?:string, usuario?:UsuarioPublico, token?:string, sucursalId?:number, reemplazada?:boolean}>`
  - `cambiarPassword(usuarioId, actual, nueva, meta) → Promise<{estado, error?}>`
  - `asignarTemporal(usuarioId, adminId, meta) → Promise<{estado, temporal?, error?}>`
  - `crearUsuario(datos, adminId) → Promise<{estado, usuario?, errores?}>`, `actualizarUsuario(id, datos, adminId) → Promise<{estado, usuario?, errores?}>`
  - `listarUsuarios({q, sucursalId, rol}) → Promise<UsuarioPublico[]>`
  - `actualizarPerfil(usuarioId, {puesto, telefono, extension, celular, correo}) → Promise<UsuarioPublico>`
  - `bitacora(evento, {usuarioId, clave, detalle, ip, agente})`, `listarBitacora({usuarioId, limit}) → Promise<Array>`
  - `MAX_INTENTOS = 5`, `MIN_BLOQUEO = 15`

- [ ] **Step 1: Pruebas que fallan** (`server/test/usuarios.test.js`)

```js
const { test, after, before } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const u = require('../auth/usuarios');
const { migrar } = require('../scripts/migrar');

let ok = true, id;
before(async () => {
  try {
    await migrar({ log: () => {} });
    await db.escribirLocal("DELETE FROM sn_usuario WHERE clave = 'PRUEBA_LOGIN'");
    const r = await u.crearUsuario({ clave: 'prueba_login', nombre: 'Prueba', apellidos: 'Login', rol: 'asesor', sucursales: [{ sucursalId: 3, clavePiso: 28 }] }, 0);
    id = r.usuario.id;
  } catch (e) { ok = false; }
});
after(async () => {
  if (ok) {
    await db.escribirLocal('DELETE FROM sn_usuario_sucursal WHERE usuario_id = ?', [id]);
    await db.escribirLocal('DELETE FROM sn_sesion WHERE usuario_id = ?', [id]);
    await db.escribirLocal('DELETE FROM sn_bitacora_acceso WHERE usuario_id = ? OR clave = ?', [id, 'PRUEBA_LOGIN']);
    await db.escribirLocal('DELETE FROM sn_usuario WHERE id = ?', [id]);
  }
  await db.cerrar();
});

test('sin contraseña no entra', async (t) => {
  if (!ok) return t.skip('sin base local');
  const r = await u.iniciarSesion({ clave: 'PRUEBA_LOGIN', password: 'loquesea' });
  assert.strictEqual(r.estado, 401);
  assert.match(r.error, /temporal/);
});

test('temporal obliga a cambiarla y el hash nunca sale', async (t) => {
  if (!ok) return t.skip('sin base local');
  const { temporal } = await u.asignarTemporal(id, 0, {});
  const r = await u.iniciarSesion({ clave: 'prueba_login', password: temporal });
  assert.strictEqual(r.estado, 200);
  assert.strictEqual(r.usuario.debeCambiar, true);
  assert.strictEqual(JSON.stringify(r).includes('$2'), false);
  const c = await u.cambiarPassword(id, temporal, 'Nieto.2026', {});
  assert.strictEqual(c.estado, 200);
  assert.strictEqual((await u.porId(id)).debeCambiar, false);
});

test('5 intentos fallidos bloquean 15 minutos', async (t) => {
  if (!ok) return t.skip('sin base local');
  for (let i = 0; i < 5; i++) await u.iniciarSesion({ clave: 'PRUEBA_LOGIN', password: 'mala' });
  const r = await u.iniciarSesion({ clave: 'PRUEBA_LOGIN', password: 'Nieto.2026' });
  assert.strictEqual(r.estado, 423);
  await db.escribirLocal('UPDATE sn_usuario SET bloqueado_hasta = NULL, intentos_fallidos = 0 WHERE id = ?', [id]);
});
```

- [ ] **Step 2: Correr** — FAIL.

- [ ] **Step 3: Implementar `server/auth/usuarios.js`**

```js
/**
 * Usuarios de Stock Nieto (base local). Modelo copiado de la app de servicio:
 * usuario + sucursales con su clave de asesor de piso del ERP, más rol.
 */
const db = require('../db');
const pw = require('./contrasenas');
const sesiones = require('./sesiones');

const ROLES = ['asesor', 'gerente', 'admin'];
const MAX_INTENTOS = 5;
const MIN_BLOQUEO = 15;
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

async function bitacora(evento, { usuarioId = null, clave = '', detalle = '', ip = '', agente = '' } = {}) {
  await db.escribirLocal('INSERT INTO sn_bitacora_acceso (usuario_id, clave, evento, detalle, ip, agente) VALUES (?, ?, ?, ?, ?, ?)',
    [usuarioId, txt(clave, 30), evento, txt(detalle, 200), txt(ip, 45), txt(agente, 200)]);
}

async function sucursalesDe(id) {
  const f = await db.escribirLocal('SELECT sucursal_id, clave_piso FROM sn_usuario_sucursal WHERE usuario_id = ? ORDER BY sucursal_id', [id]);
  return f.map(x => ({ sucursalId: x.sucursal_id, clavePiso: x.clave_piso }));
}

function publico(f, sucursales) {
  return {
    id: f.id, clave: f.clave, nombre: f.nombre, apellidos: f.apellidos, nombreCompleto: [f.nombre, f.apellidos].filter(Boolean).join(' '),
    correo: f.correo, rol: f.rol, activo: !!f.activo, debeCambiar: !!f.debe_cambiar, tieneContrasena: !!f.password_hash,
    puesto: f.puesto, telefono: f.telefono, extension: f.extension, celular: f.celular, sucursales,
  };
}

async function filaPorClave(clave) {
  const [f] = await db.escribirLocal('SELECT * FROM sn_usuario WHERE clave = ?', [txt(clave, 30).toUpperCase()]);
  return f || null;
}
async function porId(id) {
  const [f] = await db.escribirLocal('SELECT * FROM sn_usuario WHERE id = ?', [parseInt(id, 10) || 0]);
  return f ? publico(f, await sucursalesDe(f.id)) : null;
}

async function iniciarSesion({ clave, password, ip = '', agente = '' }) {
  const meta = { clave, ip, agente };
  const f = await filaPorClave(clave);
  const malo = { estado: 401, error: 'Usuario o contraseña incorrectos' };
  if (!f || !f.activo) { await bitacora('login_fallido', { ...meta, detalle: f ? 'inactivo' : 'no existe' }); return malo; }
  meta.usuarioId = f.id;
  if (f.bloqueado_hasta && new Date(String(f.bloqueado_hasta).replace(' ', 'T')) > new Date()) {
    return { estado: 423, error: `Cuenta bloqueada por intentos fallidos. Intenta de nuevo en ${MIN_BLOQUEO} minutos.` };
  }
  if (!f.password_hash) {
    await bitacora('login_fallido', { ...meta, detalle: 'sin contraseña' });
    return { estado: 401, error: 'Tu usuario aún no tiene contraseña. Pídele al administrador una contraseña temporal.' };
  }
  if (!(await pw.verificar(password, f.password_hash))) {
    const n = f.intentos_fallidos + 1;
    if (n >= MAX_INTENTOS) {
      await db.escribirLocal(`UPDATE sn_usuario SET intentos_fallidos = 0, bloqueado_hasta = NOW() + INTERVAL ${MIN_BLOQUEO} MINUTE WHERE id = ?`, [f.id]);
      await bitacora('bloqueo', meta);
    } else {
      await db.escribirLocal('UPDATE sn_usuario SET intentos_fallidos = ? WHERE id = ?', [n, f.id]);
      await bitacora('login_fallido', meta);
    }
    return malo;
  }
  await db.escribirLocal('UPDATE sn_usuario SET intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?', [f.id]);
  const sucursales = await sucursalesDe(f.id);
  const sucursalId = sucursales.length === 1 ? sucursales[0].sucursalId : 0;
  const { token, reemplazada } = await sesiones.crear({ usuarioId: f.id, sucursalId, ip, agente });
  if (reemplazada) await bitacora('sesion_reemplazada', meta);
  await bitacora('login_ok', meta);
  return { estado: 200, usuario: publico(f, sucursales), token, sucursalId, reemplazada };
}

async function cambiarPassword(usuarioId, actual, nueva, meta = {}) {
  const [f] = await db.escribirLocal('SELECT * FROM sn_usuario WHERE id = ?', [usuarioId]);
  if (!f) return { estado: 404, error: 'Usuario no encontrado' };
  if (!(await pw.verificar(actual, f.password_hash))) return { estado: 400, error: 'La contraseña actual no es correcta' };
  const err = pw.validarNueva(nueva, f.clave);
  if (err) return { estado: 400, error: err };
  if (await pw.verificar(nueva, f.password_hash)) return { estado: 400, error: 'La nueva contraseña debe ser distinta a la actual' };
  await db.escribirLocal('UPDATE sn_usuario SET password_hash = ?, debe_cambiar = 0 WHERE id = ?', [await pw.hashear(nueva), f.id]);
  await bitacora('cambio_password', { ...meta, usuarioId: f.id, clave: f.clave });
  return { estado: 200 };
}

async function asignarTemporal(usuarioId, adminId, meta = {}) {
  const [f] = await db.escribirLocal('SELECT id, clave FROM sn_usuario WHERE id = ?', [usuarioId]);
  if (!f) return { estado: 404, error: 'Usuario no encontrado' };
  const temporal = pw.generarTemporal();
  await db.escribirLocal('UPDATE sn_usuario SET password_hash = ?, debe_cambiar = 1, intentos_fallidos = 0, bloqueado_hasta = NULL WHERE id = ?',
    [await pw.hashear(temporal), f.id]);
  await sesiones.cerrarDeUsuario(f.id, 'reset_admin');
  await bitacora('reset_admin', { ...meta, usuarioId: f.id, clave: f.clave, detalle: `por usuario ${adminId}` });
  return { estado: 200, temporal };
}

function validarDatos(d = {}, nuevo) {
  const e = {};
  const clave = txt(d.clave, 30).toUpperCase();
  if (nuevo && !/^[A-Z0-9._-]{3,30}$/.test(clave)) e.clave = 'Usuario de 3 a 30 letras, números, punto o guion';
  const nombre = txt(d.nombre, 60);
  if (nuevo && !nombre) e.nombre = 'Escribe el nombre';
  if (d.rol !== undefined && !ROLES.includes(d.rol)) e.rol = 'Rol inválido';
  const correo = txt(d.correo, 120);
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) e.correo = 'Correo inválido';
  const sucursales = Array.isArray(d.sucursales) ? d.sucursales.map(s => ({
    sucursalId: parseInt(s.sucursalId, 10) || 0, clavePiso: s.clavePiso === '' || s.clavePiso == null ? null : parseInt(s.clavePiso, 10) || null,
  })).filter(s => s.sucursalId > 0) : undefined;
  return { errores: e, datos: { clave, nombre, apellidos: txt(d.apellidos, 60), correo, rol: d.rol, activo: d.activo, sucursales } };
}

async function guardarSucursales(id, sucursales) {
  await db.escribirLocal('DELETE FROM sn_usuario_sucursal WHERE usuario_id = ?', [id]);
  if (sucursales.length) {
    await db.escribirLocal('INSERT INTO sn_usuario_sucursal (usuario_id, sucursal_id, clave_piso) VALUES ?',
      [sucursales.map(s => [id, s.sucursalId, s.clavePiso])]);
  }
}

async function crearUsuario(d, adminId, origen = 'manual') {
  const { errores, datos } = validarDatos(d, true);
  if (Object.keys(errores).length) return { estado: 400, errores };
  if (await filaPorClave(datos.clave)) return { estado: 409, errores: { clave: 'Ese usuario ya existe' } };
  const r = await db.escribirLocal(
    'INSERT INTO sn_usuario (clave, nombre, apellidos, correo, rol, origen) VALUES (?, ?, ?, ?, ?, ?)',
    [datos.clave, datos.nombre, datos.apellidos, datos.correo, datos.rol || 'asesor', origen]);
  await guardarSucursales(r.insertId, datos.sucursales || []);
  return { estado: 201, usuario: await porId(r.insertId) };
}

async function actualizarUsuario(id, d, adminId) {
  const actual = await porId(id);
  if (!actual) return { estado: 404, errores: { id: 'Usuario no encontrado' } };
  const { errores, datos } = validarDatos(d, false);
  if (Object.keys(errores).length) return { estado: 400, errores };
  await db.escribirLocal('UPDATE sn_usuario SET nombre = ?, apellidos = ?, correo = ?, rol = ?, activo = ? WHERE id = ?', [
    datos.nombre || actual.nombre, d.apellidos !== undefined ? datos.apellidos : actual.apellidos,
    d.correo !== undefined ? datos.correo : actual.correo, datos.rol || actual.rol,
    d.activo === undefined ? (actual.activo ? 1 : 0) : (d.activo ? 1 : 0), actual.id]);
  if (datos.sucursales) await guardarSucursales(actual.id, datos.sucursales);
  if (d.activo === false && actual.activo) await sesiones.cerrarDeUsuario(actual.id, 'desactivado');
  return { estado: 200, usuario: await porId(actual.id) };
}

async function listarUsuarios({ q, sucursalId, rol } = {}) {
  const cond = ['1=1'], p = [];
  const t = txt(q, 60);
  if (t) { cond.push('(u.clave LIKE ? OR u.nombre LIKE ? OR u.apellidos LIKE ?)'); p.push(`%${t}%`, `%${t}%`, `%${t}%`); }
  if (ROLES.includes(rol)) { cond.push('u.rol = ?'); p.push(rol); }
  if (parseInt(sucursalId, 10)) { cond.push('EXISTS (SELECT 1 FROM sn_usuario_sucursal s WHERE s.usuario_id = u.id AND s.sucursal_id = ?)'); p.push(parseInt(sucursalId, 10)); }
  const filas = await db.escribirLocal(`SELECT u.* FROM sn_usuario u WHERE ${cond.join(' AND ')} ORDER BY u.nombre, u.apellidos LIMIT 500`, p);
  const suc = filas.length ? await db.escribirLocal(`SELECT * FROM sn_usuario_sucursal WHERE usuario_id IN (${filas.map(() => '?').join(',')})`, filas.map(f => f.id)) : [];
  return filas.map(f => publico(f, suc.filter(s => s.usuario_id === f.id).map(s => ({ sucursalId: s.sucursal_id, clavePiso: s.clave_piso }))));
}

async function actualizarPerfil(usuarioId, d = {}) {
  const correo = txt(d.correo, 120);
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return { estado: 400, errores: { correo: 'Correo inválido' } };
  await db.escribirLocal('UPDATE sn_usuario SET puesto = ?, telefono = ?, extension = ?, celular = ?, correo = ? WHERE id = ?',
    [txt(d.puesto, 60) || 'Asesor de servicio', txt(d.telefono, 25), txt(d.extension, 10), txt(d.celular, 25), correo, usuarioId]);
  return { estado: 200, usuario: await porId(usuarioId) };
}

async function listarBitacora({ usuarioId, limit } = {}) {
  const p = [];
  let cond = '1=1';
  if (parseInt(usuarioId, 10)) { cond = 'b.usuario_id = ?'; p.push(parseInt(usuarioId, 10)); }
  return db.escribirLocal(
    `SELECT b.id, b.fecha, b.evento, b.clave, b.detalle, b.ip, b.agente, u.nombre, u.apellidos
     FROM sn_bitacora_acceso b LEFT JOIN sn_usuario u ON u.id = b.usuario_id
     WHERE ${cond} ORDER BY b.id DESC LIMIT ?`, [...p, Math.min(parseInt(limit, 10) || 200, 1000)]);
}

module.exports = { ROLES, MAX_INTENTOS, MIN_BLOQUEO, porId, iniciarSesion, cambiarPassword, asignarTemporal, crearUsuario,
  actualizarUsuario, listarUsuarios, actualizarPerfil, bitacora, listarBitacora };
```

- [ ] **Step 4: Correr** — `node --test server/test/usuarios.test.js` → PASS.
- [ ] **Step 5: Revisión** — `npm test` pasa.

---

### Task 6: Middleware, rutas de auth/usuarios y protección de rutas

**Files:**
- Create: `server/auth/middleware.js`, `server/rutas/auth.js`, `server/rutas/usuarios.js`
- Modify: `server/index.js`, `server/rutas/cotizador.js`, `server/rutas/ventasCaidas.js`, `server/ventasCaidas.js`
- Test: `server/test/auth-http.test.js`

**Interfaces:**
- Produces (middleware): `cargarSesion(req,res,next)` deja `req.sesion = {token, usuario: UsuarioPublico, sucursalId} | null` y `req.motivoSesion`; `requiereSesion({roles = [], permitirCambio = false} = {})`; `exigeEncabezado`; `ponerCookie(res, token)`, `borrarCookie(res)`; `MENSAJES` (motivo → texto).
- Rutas: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/yo`, `POST /api/auth/password`, `POST /api/auth/sucursal`, `PUT /api/auth/perfil`; admin `GET/POST /api/usuarios`, `PUT /api/usuarios/:id`, `POST /api/usuarios/:id/password-temporal`, `GET /api/usuarios/bitacora`.
- Las fábricas de rutas reciben `{ horaSync, fallo, requiereSesion }`.

- [ ] **Step 1: Pruebas HTTP que fallan** (`server/test/auth-http.test.js`)

```js
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const db = require('../db');
const { migrar } = require('../scripts/migrar');
const u = require('../auth/usuarios');

let ok = true, server, base, uid, temporal;
before(async () => {
  try {
    await migrar({ log: () => {} });
    await db.escribirLocal("DELETE FROM sn_usuario WHERE clave = 'PRUEBA_HTTP'");
    uid = (await u.crearUsuario({ clave: 'PRUEBA_HTTP', nombre: 'Prueba', rol: 'asesor', sucursales: [{ sucursalId: 3, clavePiso: 28 }] }, 0)).usuario.id;
    temporal = (await u.asignarTemporal(uid, 0, {})).temporal;
  } catch { ok = false; }
  const { app } = require('../index');
  server = app.listen(0); base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  if (ok) for (const t of ['sn_sesion', 'sn_usuario_sucursal']) await db.escribirLocal(`DELETE FROM ${t} WHERE usuario_id = ?`, [uid]);
  if (ok) await db.escribirLocal('DELETE FROM sn_usuario WHERE id = ?', [uid]);
  await db.cerrar();
});

const H = { 'Content-Type': 'application/json', 'X-Stock-Nieto': '1' };
const login = (password) => fetch(`${base}/api/auth/login`, { method: 'POST', headers: H, body: JSON.stringify({ clave: 'PRUEBA_HTTP', password }) });
const cookieDe = (r) => (r.headers.get('set-cookie') || '').split(';')[0];

test('Inventario es público y el cotizador no', async () => {
  assert.strictEqual((await fetch(`${base}/api/catalogos`)).status === 401, false);
  const r = await fetch(`${base}/api/cotizaciones`);
  assert.strictEqual(r.status, 401);
  assert.strictEqual((await r.json()).motivo, 'sin_sesion');
});

test('sin encabezado X-Stock-Nieto se rechaza', async () => {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.strictEqual(r.status, 403);
});

test('login con temporal, cambio obligatorio y sesión única', async (t) => {
  if (!ok) return t.skip('sin base local');
  const r1 = await login(temporal);
  assert.strictEqual(r1.status, 200);
  const c1 = cookieDe(r1);
  assert.match(r1.headers.get('set-cookie'), /HttpOnly/);
  const bloqueada = await fetch(`${base}/api/cotizaciones`, { headers: { Cookie: c1 } });
  assert.strictEqual(bloqueada.status, 403);
  assert.strictEqual((await bloqueada.json()).motivo, 'cambiar_password');
  const cp = await fetch(`${base}/api/auth/password`, { method: 'POST', headers: { ...H, Cookie: c1 }, body: JSON.stringify({ actual: temporal, nueva: 'Nieto.2026' }) });
  assert.strictEqual(cp.status, 200);
  assert.strictEqual((await fetch(`${base}/api/cotizaciones`, { headers: { Cookie: c1 } })).status, 200);
  const c2 = cookieDe(await login('Nieto.2026'));
  const viejo = await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c1 } });
  assert.strictEqual(viejo.status, 401);
  assert.strictEqual((await viejo.json()).motivo, 'otra_sesion');
  assert.strictEqual((await fetch(`${base}/api/auth/yo`, { headers: { Cookie: c2 } })).status, 200);
});

test('un asesor no administra usuarios', async (t) => {
  if (!ok) return t.skip('sin base local');
  const c = cookieDe(await login('Nieto.2026'));
  assert.strictEqual((await fetch(`${base}/api/usuarios`, { headers: { Cookie: c } })).status, 403);
});
```

- [ ] **Step 2: Correr** — FAIL.

- [ ] **Step 3: `server/auth/middleware.js`**

```js
const config = require('../config');
const sesiones = require('./sesiones');
const usuarios = require('./usuarios');

const COOKIE = 'sn_sesion';
const MENSAJES = {
  sin_sesion: 'Inicia sesión para continuar.',
  otra_sesion: 'Tu sesión se abrió en otro dispositivo.',
  expirada: 'Tu sesión se cerró por inactividad.',
  logout: 'Cerraste sesión.',
  reset_admin: 'El administrador restableció tu contraseña. Inicia sesión de nuevo.',
  desactivado: 'Tu usuario está desactivado.',
  cambiar_password: 'Debes cambiar tu contraseña antes de continuar.',
  sin_permiso: 'No tienes permiso para esta acción.',
};

function leerCookie(req) {
  const h = req.headers.cookie || '';
  const m = h.split(';').map(s => s.trim()).find(s => s.startsWith(COOKIE + '='));
  return m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : '';
}
const atributos = () => `HttpOnly; Path=/; SameSite=Lax${config.COOKIE_SEGURA ? '; Secure' : ''}`;
const ponerCookie = (res, token) => res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; ${atributos()}`);
const borrarCookie = (res) => res.setHeader('Set-Cookie', `${COOKIE}=; Max-Age=0; ${atributos()}`);

async function cargarSesion(req, res, next) {
  req.sesion = null;
  req.motivoSesion = 'sin_sesion';
  const token = leerCookie(req);
  if (!token) return next();
  try {
    const v = await sesiones.validar(token);
    if (v.motivo) { req.motivoSesion = v.motivo; return next(); }
    const usuario = await usuarios.porId(v.usuarioId);
    if (!usuario || !usuario.activo) { await sesiones.cerrar(token, 'desactivado'); req.motivoSesion = 'desactivado'; return next(); }
    req.sesion = { token, usuario, sucursalId: v.sucursalId };
  } catch (e) {
    console.error('[sesion]', e.message);
  }
  next();
}

function requiereSesion({ roles = [], permitirCambio = false } = {}) {
  return (req, res, next) => {
    if (!req.sesion) return res.status(401).json({ error: MENSAJES[req.motivoSesion] || MENSAJES.sin_sesion, motivo: req.motivoSesion });
    if (req.sesion.usuario.debeCambiar && !permitirCambio) return res.status(403).json({ error: MENSAJES.cambiar_password, motivo: 'cambiar_password' });
    if (roles.length && !roles.includes(req.sesion.usuario.rol)) return res.status(403).json({ error: MENSAJES.sin_permiso, motivo: 'sin_permiso' });
    next();
  };
}

function exigeEncabezado(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('X-Stock-Nieto') !== '1') return res.status(403).json({ error: 'Petición no permitida.' });
  next();
}

module.exports = { cargarSesion, requiereSesion, exigeEncabezado, ponerCookie, borrarCookie, leerCookie, MENSAJES };
```

- [ ] **Step 4: `server/rutas/auth.js`**

```js
const express = require('express');
const usuarios = require('../auth/usuarios');
const sesiones = require('../auth/sesiones');
const { ponerCookie, borrarCookie } = require('../auth/middleware');
const { sucursales } = require('../catalogos');

const meta = (req) => ({ ip: req.ip, agente: req.get('user-agent') || '' });

module.exports = ({ fallo, requiereSesion }) => {
  const r = express.Router();
  const conSesion = requiereSesion({ permitirCambio: true });

  async function respuestaYo(usuario, sucursalId) {
    const todas = await sucursales();
    const mias = usuario.rol === 'admin' && !usuario.sucursales.length
      ? todas.map(s => ({ sucursalId: s.id, clavePiso: null }))
      : usuario.sucursales;
    return {
      usuario, sucursalId,
      sucursales: mias.map(s => ({ ...s, ...(todas.find(t => t.id === s.sucursalId) || {}) }))
        .map(s => ({ sucursalId: s.sucursalId, clavePiso: s.clavePiso, clave: s.clave || '', nombre: s.nombre || `Sucursal ${s.sucursalId}` })),
    };
  }

  r.post('/auth/login', async (req, res) => {
    try {
      const b = req.body || {};
      const x = await usuarios.iniciarSesion({ clave: b.clave, password: b.password, ...meta(req) });
      if (x.estado !== 200) return res.status(x.estado).json({ error: x.error });
      ponerCookie(res, x.token);
      res.json({ ...(await respuestaYo(x.usuario, x.sucursalId)), reemplazada: x.reemplazada });
    } catch (e) { fallo(res, e, 'login'); }
  });

  r.post('/auth/logout', async (req, res) => {
    try {
      if (req.sesion) { await sesiones.cerrar(req.sesion.token, 'logout'); await usuarios.bitacora('logout', { usuarioId: req.sesion.usuario.id, clave: req.sesion.usuario.clave, ...meta(req) }); }
      borrarCookie(res);
      res.json({ ok: true });
    } catch (e) { fallo(res, e, 'logout'); }
  });

  r.get('/auth/yo', conSesion, async (req, res) => {
    try { res.json(await respuestaYo(req.sesion.usuario, req.sesion.sucursalId)); } catch (e) { fallo(res, e, 'yo'); }
  });

  r.post('/auth/password', conSesion, async (req, res) => {
    try {
      const b = req.body || {};
      const x = await usuarios.cambiarPassword(req.sesion.usuario.id, b.actual, b.nueva, meta(req));
      res.status(x.estado).json(x.estado === 200 ? { ok: true } : { error: x.error });
    } catch (e) { fallo(res, e, 'password'); }
  });

  r.post('/auth/sucursal', requiereSesion(), async (req, res) => {
    try {
      const id = parseInt((req.body || {}).sucursalId, 10) || 0;
      const yo = await respuestaYo(req.sesion.usuario, req.sesion.sucursalId);
      if (!yo.sucursales.some(s => s.sucursalId === id)) return res.status(403).json({ error: 'No tienes acceso a esa sucursal' });
      await sesiones.cambiarSucursal(req.sesion.token, id);
      res.json({ ...yo, sucursalId: id });
    } catch (e) { fallo(res, e, 'sucursal'); }
  });

  r.put('/auth/perfil', requiereSesion(), async (req, res) => {
    try {
      const x = await usuarios.actualizarPerfil(req.sesion.usuario.id, req.body || {});
      res.status(x.estado).json(x.estado === 200 ? { usuario: x.usuario } : { errores: x.errores });
    } catch (e) { fallo(res, e, 'perfil'); }
  });
  return r;
};
```

- [ ] **Step 5: `server/rutas/usuarios.js`**

```js
const express = require('express');
const usuarios = require('../auth/usuarios');

module.exports = ({ fallo, requiereSesion }) => {
  const r = express.Router();
  const admin = requiereSesion({ roles: ['admin'] });
  const meta = (req) => ({ ip: req.ip, agente: req.get('user-agent') || '' });

  r.get('/usuarios', admin, async (req, res) => {
    try { res.json({ usuarios: await usuarios.listarUsuarios(req.query) }); } catch (e) { fallo(res, e, 'usuarios'); }
  });
  r.get('/usuarios/bitacora', admin, async (req, res) => {
    try { res.json({ eventos: await usuarios.listarBitacora(req.query) }); } catch (e) { fallo(res, e, 'bitacora'); }
  });
  r.post('/usuarios', admin, async (req, res) => {
    try { const x = await usuarios.crearUsuario(req.body || {}, req.sesion.usuario.id); res.status(x.estado).json(x); } catch (e) { fallo(res, e, 'crear-usuario'); }
  });
  r.put('/usuarios/:id', admin, async (req, res) => {
    try { const x = await usuarios.actualizarUsuario(req.params.id, req.body || {}, req.sesion.usuario.id); res.status(x.estado).json(x); } catch (e) { fallo(res, e, 'editar-usuario'); }
  });
  r.post('/usuarios/:id/password-temporal', admin, async (req, res) => {
    try { const x = await usuarios.asignarTemporal(parseInt(req.params.id, 10), req.sesion.usuario.id, meta(req)); res.status(x.estado).json(x); }
    catch (e) { fallo(res, e, 'temporal'); }
  });
  return r;
};
```

- [ ] **Step 6: Conectar en `server/index.js`**

Reemplazar el bloque de la sesión de relleno y el registro de rutas:

```js
const { cargarSesion, requiereSesion, exigeEncabezado } = require('./auth/middleware');
app.set('trust proxy', 'loopback');
app.use('/api', exigeEncabezado, cargarSesion);
```

(eliminar `const sesion = (req, res, next) => next();`) y:

```js
const rutas = [
  ['./rutas/auth', '/api'],
  ['./rutas/usuarios', '/api'],
  ['./rutas/catalogos', '/api'],
  ['./rutas/articulos', '/api'],
  ['./rutas/exportar', '/api'],
  ['./rutas/ventasCaidas', '/api'],
  ['./rutas/cotizador', '/api'],
];
for (const [mod, base] of rutas) {
  const archivo = path.join(__dirname, mod + '.js');
  if (fs.existsSync(archivo)) app.use(base, require(mod)({ horaSync, fallo, requiereSesion }));
}
```

- [ ] **Step 7: Proteger el cotizador** (`server/rutas/cotizador.js`)

Cambiar la firma a `module.exports = ({ horaSync, fallo, requiereSesion }) => {`, definir `const s = requiereSesion();` y agregar `s` como segundo argumento a **todas** las rutas del archivo (`r.get('/clientes', s, async …)`, `r.post('/cotizaciones/calcular', s, …)`, etc.). (Las rutas `/asesores` y `/asesores/:login` se eliminan en Task 10.)

- [ ] **Step 8: Venta caída firmada por la sesión**

`server/rutas/ventasCaidas.js`:

```js
  r.post('/ventas-caidas', async (req, res) => {
    try {
      const cuerpo = { ...(req.body || {}) };
      if (req.sesion) cuerpo.usuario = req.sesion.usuario.clave;   // con sesión, firma el usuario real
      const { estado, ...resto } = await registrarVC(cuerpo);
      res.status(estado).json(resto);
    } catch (e) { fallo(res, e, 'ventas-caidas'); }
  });
```

(La fábrica cambia a `({ fallo }) =>` sin más cambios; `usuario` ya se limita a 20 caracteres en `validarVC`.)

- [ ] **Step 9: Correr** — `node --test server/test/auth-http.test.js` → PASS. Luego `npm test` → todas pasan.

---

### Task 7: Importación de usuarios desde la app de servicio

**Files:**
- Create: `server/auth/importar.js`, `server/scripts/importar-usuarios.js`
- Modify: `server/rutas/usuarios.js` (endpoint `POST /api/usuarios/importar`)
- Test: `server/test/importar.test.js`

**Interfaces:**
- Consumes: `erp.asesoresPiso(sucursalId)`, `usuarios.crearUsuario(d, adminId, 'app')`, `catalogos.sucursales()`, `config.WS_HOSTS_FILE`.
- Produces: `emparejarSucursal(acceso:{nombre,dns,ip}, mapaHosts, sucursales) → number|0`; `importar(lista, {adminId, validarPiso = true}) → Promise<{creados, existentes, sinSucursal: string[], clavePisoInvalida: Array<{clave, sucursalId, clavePiso}>}>`.

Formato de entrada (`usuarios_app.json`): arreglo de
`{ clave, nombre, apellidos, correo, estatus, clavePiso, sucursales: [{ nombre, dns, ip }] }`.

- [ ] **Step 1: Pruebas que fallan**

```js
const { test } = require('node:test');
const assert = require('node:assert');
const { emparejarSucursal } = require('../auth/importar');

const suc = [{ id: 2, clave: 'QRO', nombre: 'Querétaro' }, { id: 3, clave: 'CEL', nombre: 'Celaya' }, { id: 15, clave: 'TLA', nombre: 'Tlalnepantla' }];
const mapa = { mllnqf: 2, mllncf: 3, mllntlf: 15 };

test('empareja por host del ERP, IP o nombre', () => {
  assert.strictEqual(emparejarSucursal({ dns: 'MLLNCF' }, mapa, suc), 3);
  assert.strictEqual(emparejarSucursal({ dns: 'x', nombre: 'QUERETARO' }, mapa, suc), 2);
  assert.strictEqual(emparejarSucursal({ nombre: 'Sucursal Tlalnepantla' }, mapa, suc), 15);
  assert.strictEqual(emparejarSucursal({ nombre: 'Monterrey' }, mapa, suc), 0);
});
```

- [ ] **Step 2: Correr** — FAIL.

- [ ] **Step 3: `server/auth/importar.js`**

```js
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
  const n = norm(a.nombre);
  if (!n) return 0;
  const s = lista.find(x => norm(x.nombre) === n || n.includes(norm(x.nombre)) || norm(x.clave) === n);
  return s ? s.id : 0;
}

async function importar(lista, { adminId = 0, validarPiso = true } = {}) {
  const mapa = mapaHosts();
  const todas = await sucursales();
  const res = { creados: 0, existentes: 0, sinSucursal: [], clavePisoInvalida: [] };
  const pisos = {};
  for (const x of Array.isArray(lista) ? lista : []) {
    if (String(x.estatus || 'A').toUpperCase() !== 'A') continue;
    const sucs = [...new Set((x.sucursales || []).map(a => emparejarSucursal(a, mapa, todas)).filter(Boolean))];
    if (!sucs.length) res.sinSucursal.push(String(x.clave));
    const clavePiso = parseInt(x.clavePiso, 10) || null;
    if (validarPiso && clavePiso) {
      for (const id of sucs) {
        if (!pisos[id]) pisos[id] = await erp.asesoresPiso(id).catch(() => []);
        if (!pisos[id].some(a => a.clave === clavePiso)) res.clavePisoInvalida.push({ clave: x.clave, sucursalId: id, clavePiso });
      }
    }
    const r = await usuarios.crearUsuario({
      clave: x.clave, nombre: x.nombre, apellidos: x.apellidos, correo: x.correo, rol: 'asesor',
      sucursales: sucs.map(id => ({ sucursalId: id, clavePiso })),
    }, adminId, 'app');
    if (r.estado === 201) res.creados++; else if (r.estado === 409) res.existentes++;
  }
  return res;
}

module.exports = { importar, emparejarSucursal, mapaHosts };
```

- [ ] **Step 4: Script de línea de comandos `server/scripts/importar-usuarios.js`**

```js
// Uso: node server/scripts/importar-usuarios.js C:\Users\SISTEMAS\Downloads\usuarios_app.json
const fs = require('fs');
const db = require('../db');
const { migrar } = require('./migrar');
const { importar } = require('../auth/importar');

(async () => {
  const archivo = process.argv[2];
  if (!archivo) throw new Error('Indica la ruta del JSON exportado de la app');
  await migrar({ log: () => {} });
  const lista = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  console.log(await importar(lista, { adminId: 0 }));
  await db.cerrar();
})().catch(async e => { console.error(e.message); await db.cerrar(); process.exit(1); });
```

Y en `server/rutas/usuarios.js`:

```js
  r.post('/usuarios/importar', admin, async (req, res) => {
    try { res.json(await require('../auth/importar').importar((req.body || {}).usuarios, { adminId: req.sesion.usuario.id })); }
    catch (e) { fallo(res, e, 'importar'); }
  });
```

(`express.json` en `index.js` sube su límite a `'2mb'` solo si la lista no cabe en 50kb; con ~150 usuarios cabe.)

- [ ] **Step 5: Correr** — `node --test server/test/importar.test.js` → PASS.

- [ ] **Step 6: Primer administrador y exportación (manual, con el usuario)**

Crear el admin local (el usuario elige su clave):

```bash
node -e "require('./server/scripts/migrar').migrar({log:()=>{}}).then(()=>require('./server/auth/usuarios').crearUsuario({clave:'ADMIN',nombre:'Administrador',rol:'admin'},0)).then(r=>require('./server/auth/usuarios').asignarTemporal(r.usuario.id,0,{})).then(t=>{console.log('Temporal:',t.temporal);process.exit(0)})"
```

Comando para que el usuario lo corra **en el servidor de la app** (primero revisar columnas con `DESCRIBE usuario; DESCRIBE acceso; DESCRIBE sucursal;` en la base `carservices` y ajustar nombres si difieren):

```bash
mysql carservices -N -e "SELECT JSON_ARRAYAGG(JSON_OBJECT('clave',u.UsuarioClave,'nombre',u.UsuarioNombre,'apellidos',u.UsuarioApellidos,'correo',u.UsuarioEmail,'estatus',u.UsuarioEstatus,'clavePiso',u.UsuarioClavePiso,'sucursales',(SELECT JSON_ARRAYAGG(JSON_OBJECT('nombre',s.SucursalNombre,'dns',s.SucursalDNS,'ip',s.SucursalIP)) FROM acceso a JOIN sucursal s ON s.SucursalID=a.SucursalID WHERE a.UsuarioID=u.UsuarioID AND a.AccesoEstatus='A'))) FROM usuario u"
```

El usuario copia la salida a `C:\Users\SISTEMAS\Downloads\usuarios_app.json` y se corre:
`node server/scripts/importar-usuarios.js C:\Users\SISTEMAS\Downloads\usuarios_app.json`
Expected: `{ creados: N, existentes: 0, sinSucursal: [...], clavePisoInvalida: [...] }` — revisar con el usuario las listas de no emparejados.

- [ ] **Step 7: Revisión** — `npm test` pasa.

---

### Task 8: Frontend — sesión, inicio de sesión y candado de vistas

**Files:**
- Create: `frontend/src/sesion.jsx`, `frontend/src/components/Login.jsx`
- Modify: `frontend/src/api.js`, `frontend/src/App.jsx`, `frontend/src/components/Encabezado.jsx`, `frontend/src/components/VentaCaida.jsx`, `frontend/src/index.css`

**Interfaces:**
- Consumes: rutas de Task 6.
- Produces: `SesionProvider`, `useSesion() → { yo: {usuario, sucursalId, sucursales} | null, cargando, entrar(clave, password), salir(), cambiarPassword(actual, nueva), elegirSucursal(id), pedirLogin(motivo?), motivo }`. `api` agrega `login, logout, yo, cambiarPassword, elegirSucursal, guardarPerfil, usuarios, crearUsuario, editarUsuario, temporal, bitacora` y emite el evento de ventana `sn:sesion-perdida` con `{detail: {motivo, error}}` en cada 401 con `motivo`.

- [ ] **Step 1: `api.js` — encabezado anti-CSRF y aviso de sesión perdida**

Reemplazar `pedir` por:

```js
const MODIFICA = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

async function pedir(url, opciones = {}) {
  const metodo = (opciones.method || 'GET').toUpperCase()
  const headers = { ...(opciones.headers || {}), ...(MODIFICA.has(metodo) ? { 'X-Stock-Nieto': '1' } : {}) }
  const r = await fetch(url, { ...opciones, headers, credentials: 'same-origin' })
  let datos = null
  try { datos = await r.json() } catch { /* respuesta sin cuerpo */ }
  if (r.status === 401 && datos?.motivo && !url.startsWith('/api/auth/login')) {
    window.dispatchEvent(new CustomEvent('sn:sesion-perdida', { detail: { motivo: datos.motivo, error: datos.error } }))
  }
  if (!r.ok && r.status !== 409) {
    const e = new Error((datos && (datos.error || Object.values(datos.errores || {})[0])) || 'No se pudo consultar la información.')
    e.estado = r.status
    e.datos = datos
    throw e
  }
  return { estado: r.status, ...datos }
}
const json = (method, cuerpo) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo || {}) })
```

Agregar al objeto `api`:

```js
  login: (clave, password) => pedir('/api/auth/login', json('POST', { clave, password })),
  logout: () => pedir('/api/auth/logout', json('POST')),
  yo: () => pedir('/api/auth/yo'),
  cambiarPassword: (actual, nueva) => pedir('/api/auth/password', json('POST', { actual, nueva })),
  elegirSucursal: (sucursalId) => pedir('/api/auth/sucursal', json('POST', { sucursalId })),
  guardarPerfil: (perfil) => pedir('/api/auth/perfil', json('PUT', perfil)),
  usuarios: (p) => pedir('/api/usuarios?' + qs(p || {})),
  crearUsuario: (d) => pedir('/api/usuarios', json('POST', d)),
  editarUsuario: (id, d) => pedir(`/api/usuarios/${id}`, json('PUT', d)),
  temporal: (id) => pedir(`/api/usuarios/${id}/password-temporal`, json('POST')),
  bitacora: (p) => pedir('/api/usuarios/bitacora?' + qs(p || {})),
```

(`qs` ya existe en el archivo; las llamadas existentes con `method: 'POST'` reciben el encabezado automáticamente.)

- [ ] **Step 2: `frontend/src/sesion.jsx`**

```jsx
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api'

const Ctx = createContext(null)
export const useSesion = () => useContext(Ctx)

export function SesionProvider({ children }) {
  const [yo, setYo] = useState(null)
  const [cargando, setCargando] = useState(true)
  const [pedido, setPedido] = useState(null)   // { motivo, error, alEntrar } cuando hay que mostrar el login

  useEffect(() => { api.yo().then(setYo).catch(() => setYo(null)).finally(() => setCargando(false)) }, [])
  useEffect(() => {
    const perdida = (e) => { setYo(null); setPedido({ motivo: e.detail.motivo, error: e.detail.error }) }
    window.addEventListener('sn:sesion-perdida', perdida)
    return () => window.removeEventListener('sn:sesion-perdida', perdida)
  }, [])

  const entrar = useCallback(async (clave, password) => {
    const r = await api.login(clave, password)
    setYo(r)
    const alEntrar = pedido?.alEntrar
    setPedido(r.usuario.debeCambiar || (!r.sucursalId && r.sucursales.length > 1) ? { paso: r.usuario.debeCambiar ? 'cambiar' : 'sucursal', alEntrar } : null)
    if (!r.usuario.debeCambiar && r.sucursalId && alEntrar) alEntrar()
    return r
  }, [pedido])
  const salir = useCallback(async () => { await api.logout().catch(() => {}); setYo(null) }, [])
  const cambiarPassword = useCallback(async (actual, nueva) => {
    await api.cambiarPassword(actual, nueva)
    const r = await api.yo(); setYo(r)
    const alEntrar = pedido?.alEntrar
    if (!r.sucursalId && r.sucursales.length > 1) setPedido({ paso: 'sucursal', alEntrar })
    else { setPedido(null); alEntrar?.() }
  }, [pedido])
  const elegirSucursal = useCallback(async (id) => {
    const r = await api.elegirSucursal(id); setYo(r)
    const alEntrar = pedido?.alEntrar
    setPedido(null); alEntrar?.()
  }, [pedido])
  const pedirLogin = useCallback((alEntrar) => setPedido({ alEntrar }), [])
  const cerrarLogin = useCallback(() => setPedido(null), [])

  return <Ctx.Provider value={{ yo, cargando, pedido, entrar, salir, cambiarPassword, elegirSucursal, pedirLogin, cerrarLogin, setYo }}>{children}</Ctx.Provider>
}
```

- [ ] **Step 3: `frontend/src/components/Login.jsx`** (modal: iniciar sesión, cambio obligatorio y elección de sucursal)

```jsx
import { useEffect, useRef, useState } from 'react'
import { KeyRound, LogIn, Store, X } from 'lucide-react'
import { useSesion } from '../sesion'

const AVISO = {
  otra_sesion: 'Tu sesión se abrió en otro dispositivo.',
  expirada: 'Tu sesión se cerró por inactividad.',
  reset_admin: 'El administrador restableció tu contraseña.',
  desactivado: 'Tu usuario está desactivado.',
}

export default function Login() {
  const { yo, pedido, entrar, cambiarPassword, elegirSucursal, cerrarLogin } = useSesion()
  const ref = useRef(null)
  const [clave, setClave] = useState('')
  const [pass, setPass] = useState('')
  const [nueva, setNueva] = useState('')
  const [nueva2, setNueva2] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { if (pedido && !ref.current?.open) ref.current?.showModal() ; if (!pedido) ref.current?.close() }, [pedido])
  if (!pedido) return null
  const paso = pedido.paso || 'login'
  const correr = async (fn) => { setError(''); setEnviando(true); try { await fn() } catch (e) { setError(e.message) } finally { setEnviando(false) } }

  return (
    <dialog ref={ref} className="modal login" onCancel={(e) => { e.preventDefault(); if (paso === 'login') cerrarLogin() }}>
      {paso === 'login' && (
        <form onSubmit={(e) => { e.preventDefault(); correr(() => entrar(clave.trim(), pass)) }}>
          <div className="mh"><h2>Iniciar sesión</h2><p>Mostrador y Cotización requieren tu usuario.</p></div>
          <div className="mb">
            {AVISO[pedido.motivo] && <div className="warnbox">{AVISO[pedido.motivo]}</div>}
            <label className="fl full">Usuario<input value={clave} onChange={(e) => setClave(e.target.value.toUpperCase())} autoFocus autoComplete="username" /></label>
            <label className="fl full">Contraseña<input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="current-password" /></label>
            {error && <div className="err full">{error}</div>}
          </div>
          <div className="mf">
            <button type="button" className="btn" onClick={cerrarLogin}><X />Cancelar</button>
            <button className="btn blue" disabled={enviando || !clave || !pass}><LogIn />{enviando ? 'Entrando…' : 'Entrar'}</button>
          </div>
        </form>
      )}
      {paso === 'cambiar' && (
        <form onSubmit={(e) => { e.preventDefault(); if (nueva !== nueva2) return setError('Las contraseñas no coinciden'); correr(() => cambiarPassword(pass, nueva)) }}>
          <div className="mh"><h2>Crea tu contraseña</h2><p>Tu contraseña es temporal. Escribe una nueva que solo tú conozcas (mínimo 8 caracteres).</p></div>
          <div className="mb">
            <label className="fl full">Nueva contraseña<input type="password" value={nueva} onChange={(e) => setNueva(e.target.value)} autoFocus autoComplete="new-password" /></label>
            <label className="fl full">Repite la nueva contraseña<input type="password" value={nueva2} onChange={(e) => setNueva2(e.target.value)} autoComplete="new-password" /></label>
            {error && <div className="err full">{error}</div>}
          </div>
          <div className="mf"><button className="btn blue" disabled={enviando || nueva.length < 8}><KeyRound />Guardar contraseña</button></div>
        </form>
      )}
      {paso === 'sucursal' && yo && (
        <div>
          <div className="mh"><h2>¿En qué sucursal trabajas hoy?</h2><p>Las cotizaciones y las condiciones del ERP serán de esta sucursal.</p></div>
          <div className="mb login-sucs">
            {yo.sucursales.map(s => <button key={s.sucursalId} className="btn" onClick={() => correr(() => elegirSucursal(s.sucursalId))}><Store />{s.nombre}</button>)}
            {error && <div className="err full">{error}</div>}
          </div>
        </div>
      )}
    </dialog>
  )
}
```

Nota: en el paso `cambiar`, `pass` sigue teniendo la temporal escrita en el paso `login` (mismo componente).

- [ ] **Step 4: `App.jsx` — envolver, candado de vistas y menú**

En `main.jsx` (o donde se monta `<App />`) envolver: `<SesionProvider><App /></SesionProvider>`.
En `App.jsx`:
1. `import { useSesion } from './sesion'` y `import Login from './components/Login'`.
2. Dentro de `App`: `const { yo, pedirLogin } = useSesion()`.
3. Cambiar `cambiarVista`:

```jsx
  const VISTAS_CON_SESION = ['mostrador', 'cotizador', 'cotizaciones']
  const cambiarVista = (vista) => {
    if (VISTAS_CON_SESION.includes(vista) && !yo?.sucursalId) { pedirLogin(() => cambiarVista(vista)); return }
    cambiar({ vista, orden: vista === 'mostrador' ? 'disp' : 'cat' }); setConsulta(n => n + 1)
    api.catalogos().then(c => { setCatalogos(c); setSincronizado(c.sincronizado) }).catch(() => {})
  }
```

4. Si se pierde la sesión estando en una vista protegida, volver a Inventario:

```jsx
  useEffect(() => { if (!yo && ['mostrador', 'cotizador', 'cotizaciones'].includes(estado.vista)) cambiar({ vista: 'inventario', orden: 'cat' }) }, [yo]) // eslint-disable-line react-hooks/exhaustive-deps
```

5. El botón "Cotización" del encabezado usa `onCotizacion={() => cambiarVista('cotizador')}`; `onVolver` del cotizador ya usa `cambiarVista('mostrador')`.
6. La sucursal de Mostrador ("Disponible aquí") arranca con la de la sesión: `useEffect(() => { const s = yo?.sucursales.find(x => x.sucursalId === yo.sucursalId); if (s?.clave) cambiar({ sucursal: s.clave }) }, [yo?.sucursalId])`.
7. Renderizar `<Login />` al final, junto a los visores.

- [ ] **Step 5: `Encabezado.jsx` — usuario y menú**

Agregar props `yo, onEntrar, onSalir, onPerfil, onUsuarios, onSucursal` y, después del botón de Cotización:

```jsx
      {yo ? (
        <div className="dd usuario-menu">
          <details>
            <summary className="btn-usuario" aria-label="Menú de usuario"><UserRound /><span className="txt">{yo.usuario.nombre}{suc ? `, ${suc.nombre}` : ''}</span></summary>
            <div className="ddpop r">
              <button onClick={onPerfil}><IdCard className="ic-18" />Mi perfil</button>
              {yo.sucursales.length > 1 && <button onClick={onSucursal}><Store className="ic-18" />Cambiar sucursal</button>}
              {yo.usuario.rol === 'admin' && <button onClick={onUsuarios}><Users className="ic-18" />Usuarios</button>}
              <button onClick={onSalir}><LogOut className="ic-18" />Cerrar sesión</button>
            </div>
          </details>
        </div>
      ) : <button type="button" className="btn-usuario" onClick={onEntrar}><LogIn /><span className="txt">Iniciar sesión</span></button>}
```

con `const suc = yo?.sucursales.find(s => s.sucursalId === yo.sucursalId)` e íconos `UserRound, IdCard, Store, Users, LogOut, LogIn` de `lucide-react`. En `sesion.jsx` agregar y exponer en el `value` del Provider:

```jsx
  const pedirSucursal = useCallback(() => setPedido({ paso: 'sucursal' }), [])
```

Desde `App.jsx` (con `const { yo, pedirLogin, pedirSucursal, salir } = useSesion()`): `onEntrar={() => pedirLogin()}`, `onSalir={salir}`, `onSucursal={pedirSucursal}`.

CSS (`index.css`):

```css
.btn-usuario { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line); background: #fff; border-radius: 10px; padding: 8px 12px; font-weight: 700; font-size: 14px; color: var(--ink); cursor: pointer; list-style: none }
.btn-usuario::-webkit-details-marker { display: none }
.btn-usuario svg { width: 17px; height: 17px }
.usuario-menu details[open] > summary { border-color: var(--blue) }
dialog.login { width: min(420px, 94vw) }
.login .mb { grid-template-columns: 1fr }
.login-sucs { display: grid; gap: 8px }
.login-sucs .btn { justify-content: flex-start; padding: 11px 12px; font-size: 15px }
@media (max-width: 640px) { .btn-usuario { padding: 6px 7px } }
```

- [ ] **Step 6: `VentaCaida.jsx` — usuario de la sesión**

`const { yo } = useSesion()`; el estado inicial `usuario: yo?.usuario.clave || leerRegistra()`; si `yo` existe, el campo "Registra" se muestra de solo lectura con el nombre (`<input value={yo.usuario.nombreCompleto} readOnly />`).

- [ ] **Step 7: Compilar y probar en el navegador**

Run: `cd frontend && npx vite build`; reiniciar `node server/index.js`.
Verificar: sin sesión Inventario funciona; clic en Mostrador abre el login; usuario con temporal pide nueva contraseña; tras entrar, Mostrador abre; abrir sesión en otra ventana privada cierra la primera con "Tu sesión se abrió en otro dispositivo".

- [ ] **Step 8: Revisión** — `npm test` pasa.

---

### Task 9: Frontend — Mi perfil y Usuarios (admin)

**Files:**
- Create: `frontend/src/components/MiPerfil.jsx`, `frontend/src/components/Usuarios.jsx`
- Modify: `frontend/src/App.jsx` (vista `usuarios` y modal de perfil), `frontend/src/index.css`

**Interfaces:**
- Consumes: `api.guardarPerfil`, `api.usuarios`, `api.crearUsuario`, `api.editarUsuario`, `api.temporal`, `api.bitacora`, `catalogos.sucursales`, `useSesion().setYo`.

- [ ] **Step 1: `MiPerfil.jsx`** (modal)

```jsx
import { useEffect, useRef, useState } from 'react'
import { Save, X } from 'lucide-react'
import { api } from '../api'
import { useSesion } from '../sesion'

export default function MiPerfil({ onCerrar }) {
  const { yo, setYo } = useSesion()
  const ref = useRef(null)
  const u = yo.usuario
  const [f, setF] = useState({ puesto: u.puesto, telefono: u.telefono, extension: u.extension, celular: u.celular, correo: u.correo })
  const [error, setError] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const guardar = async () => {
    try { const r = await api.guardarPerfil(f); setYo({ ...yo, usuario: r.usuario }); onCerrar() } catch (e) { setError(e.message) }
  }
  return (
    <dialog ref={ref} className="modal" onClose={onCerrar}>
      <div className="mh"><h2>Mi perfil</h2><p>Estos datos salen en el PDF de tus cotizaciones.</p></div>
      <div className="mb">
        <label className="fl full">Puesto<input value={f.puesto} onChange={set('puesto')} maxLength={60} /></label>
        <label className="fl">Teléfono<input value={f.telefono} onChange={set('telefono')} maxLength={25} /></label>
        <label className="fl">Extensión<input value={f.extension} onChange={set('extension')} maxLength={10} /></label>
        <label className="fl">Celular<input value={f.celular} onChange={set('celular')} maxLength={25} /></label>
        <label className="fl">Correo<input value={f.correo} onChange={set('correo')} maxLength={120} /></label>
        {error && <div className="err full">{error}</div>}
      </div>
      <div className="mf"><button className="btn" onClick={onCerrar}><X />Cancelar</button><button className="btn blue" onClick={guardar}><Save />Guardar</button></div>
    </dialog>
  )
}
```

- [ ] **Step 2: `Usuarios.jsx`** (vista completa)

```jsx
import { useEffect, useState } from 'react'
import { ArrowLeft, KeyRound, Plus, Save, Search, UserCheck, UserX } from 'lucide-react'
import { api } from '../api'

const ROLES = [['asesor', 'Asesor'], ['gerente', 'Gerente'], ['admin', 'Administrador']]
const EVENTO = { login_ok: 'Entró', login_fallido: 'Intento fallido', bloqueo: 'Bloqueado', cambio_password: 'Cambió contraseña',
  logout: 'Cerró sesión', sesion_reemplazada: 'Sesión cerrada por otro dispositivo', reset_admin: 'Contraseña restablecida' }

function Editor({ u, catalogos, onGuardado, onCancelar }) {
  const [f, setF] = useState(u || { clave: '', nombre: '', apellidos: '', correo: '', rol: 'asesor', activo: true, sucursales: [] })
  const [errores, setErrores] = useState({})
  const [temporal, setTemporal] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const tieneSuc = (id) => f.sucursales.find(s => s.sucursalId === id)
  const alternarSuc = (id) => setF({ ...f, sucursales: tieneSuc(id) ? f.sucursales.filter(s => s.sucursalId !== id) : [...f.sucursales, { sucursalId: id, clavePiso: null }] })
  const piso = (id, v) => setF({ ...f, sucursales: f.sucursales.map(s => (s.sucursalId === id ? { ...s, clavePiso: v } : s)) })
  const guardar = async () => {
    setErrores({})
    try { const r = u ? await api.editarUsuario(u.id, f) : await api.crearUsuario(f); onGuardado(r.usuario) }
    catch (e) { setErrores(e.datos?.errores || { general: e.message }) }
  }
  const darTemporal = async () => { const r = await api.temporal(u.id); setTemporal(r.temporal) }
  return (
    <section className="cz-card">
      <h3>{u ? `Editar ${u.clave}` : 'Nuevo usuario'}</h3>
      <div className="mb" style={{ padding: 0 }}>
        <label className="fl">Usuario<input value={f.clave} onChange={set('clave')} disabled={!!u} maxLength={30} />{errores.clave && <span className="err">{errores.clave}</span>}</label>
        <label className="fl">Rol<select value={f.rol} onChange={set('rol')}>{ROLES.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
        <label className="fl">Nombre<input value={f.nombre} onChange={set('nombre')} maxLength={60} />{errores.nombre && <span className="err">{errores.nombre}</span>}</label>
        <label className="fl">Apellidos<input value={f.apellidos} onChange={set('apellidos')} maxLength={60} /></label>
        <label className="fl full">Correo<input value={f.correo} onChange={set('correo')} maxLength={120} /></label>
        <div className="fl full">Sucursales y clave de asesor de piso (ERP)
          <div className="usr-sucs">
            {catalogos.sucursales.map(s => (
              <label key={s.id} className={'usr-suc' + (tieneSuc(s.id) ? ' on' : '')}>
                <input type="checkbox" checked={!!tieneSuc(s.id)} onChange={() => alternarSuc(s.id)} />{s.nombre}
                {tieneSuc(s.id) && <input className="usr-piso" inputMode="numeric" placeholder="Clave piso" value={tieneSuc(s.id).clavePiso ?? ''} onChange={(e) => piso(s.id, e.target.value.replace(/\D/g, ''))} />}
              </label>))}
          </div>
        </div>
        {errores.general && <div className="err full">{errores.general}</div>}
      </div>
      {temporal && <div className="warnbox" style={{ marginTop: 10 }}>Contraseña temporal: <b className="temporal">{temporal}</b>. Entrégala al usuario; no se volverá a mostrar.</div>}
      <div className="mf" style={{ padding: '12px 0 0' }}>
        {u && <button className="btn" onClick={darTemporal}><KeyRound />Contraseña temporal</button>}
        {u && <button className="btn" onClick={async () => onGuardado((await api.editarUsuario(u.id, { activo: !u.activo })).usuario)}>{u.activo ? <><UserX />Desactivar</> : <><UserCheck />Activar</>}</button>}
        <button className="btn" onClick={onCancelar}>Cerrar</button>
        <button className="btn blue" onClick={guardar}><Save />Guardar</button>
      </div>
    </section>
  )
}

export default function Usuarios({ catalogos, onVolver }) {
  const [q, setQ] = useState('')
  const [lista, setLista] = useState([])
  const [editando, setEditando] = useState(null)   // null | 'nuevo' | usuario
  const [eventos, setEventos] = useState([])
  const cargar = () => api.usuarios({ q }).then(r => setLista(r.usuarios)).catch(() => {})
  useEffect(() => { const t = setTimeout(cargar, 250); return () => clearTimeout(t) }, [q]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.bitacora({ limit: 50 }).then(r => setEventos(r.eventos)).catch(() => {}) }, [lista])
  const nomSuc = (id) => catalogos.sucursales.find(s => s.id === id)?.nombre || id
  return (
    <div className="cz">
      <div className="cz-barra">
        <button className="btn" onClick={onVolver}><ArrowLeft />Volver</button>
        <div className="cz-titulo"><h2>Usuarios</h2><span className="d-meta">Altas, roles, sucursales y contraseñas temporales</span></div>
        <div className="cz-barra-der"><button className="btn blue" onClick={() => setEditando('nuevo')}><Plus />Nuevo usuario</button></div>
      </div>
      {editando && <Editor u={editando === 'nuevo' ? null : editando} catalogos={catalogos} onCancelar={() => setEditando(null)} onGuardado={(u) => { setEditando(u); cargar() }} />}
      <section className="cz-card">
        <div className="qbox chica"><Search className="ic-18" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por usuario o nombre" /></div>
        <table className="cz-tabla mis" style={{ marginTop: 10 }}>
          <thead><tr><th className="l">Usuario</th><th className="l">Nombre</th><th className="l">Rol</th><th className="l">Sucursales</th><th>Estado</th></tr></thead>
          <tbody>{lista.map(u => (
            <tr key={u.id} className="clic" onClick={() => setEditando(u)}>
              <td className="l"><b>{u.clave}</b></td><td className="l">{u.nombreCompleto}</td><td className="l">{ROLES.find(r => r[0] === u.rol)?.[1]}</td>
              <td className="l d-meta">{u.sucursales.map(s => `${nomSuc(s.sucursalId)}${s.clavePiso ? ` (${s.clavePiso})` : ''}`).join(', ') || '—'}</td>
              <td>{!u.activo ? <span className="stpill st-f">Inactivo</span> : !u.tieneContrasena ? <span className="stpill st-o">Sin contraseña</span> : u.debeCambiar ? <span className="stpill st-o">Temporal</span> : <span className="stpill st-g">Activo</span>}</td>
            </tr>))}</tbody>
        </table>
      </section>
      <section className="cz-card">
        <h3>Bitácora de accesos</h3>
        <table className="cz-tabla"><tbody>{eventos.map(e => (
          <tr key={e.id}><td className="l d-meta">{e.fecha}</td><td className="l">{[e.nombre, e.apellidos].filter(Boolean).join(' ') || e.clave}</td><td className="l">{EVENTO[e.evento] || e.evento}</td><td className="l d-meta">{e.ip}</td></tr>))}</tbody></table>
      </section>
    </div>
  )
}
```

CSS:

```css
.usr-sucs { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px; margin-top: 4px }
.usr-suc { display: flex; align-items: center; gap: 6px; border: 1px solid var(--line); border-radius: var(--r-sm); padding: 6px 8px; color: var(--ink); font-size: 13px }
.usr-suc.on { border-color: var(--blue); background: var(--blue-tint) }
.usr-piso { width: 76px; margin-left: auto; border: 1px solid var(--line); border-radius: 6px; padding: 3px 6px }
.temporal { font-family: ui-monospace, Consolas, monospace; font-size: 16px; letter-spacing: .05em }
```

- [ ] **Step 3: Conectar en `App.jsx`**

Vista nueva `usuarios` (protegida: solo `yo?.usuario.rol === 'admin'`), dentro de la rama `enPantallaCot` o su equivalente: `estado.vista === 'usuarios' ? <Usuarios catalogos={catalogos} onVolver={() => cambiarVista('inventario')} />`. Agregar `'usuarios'` a `VISTAS_CON_SESION` y a la condición `enPantallaCot`. Estado `const [perfil, setPerfil] = useState(false)` y `{perfil && <MiPerfil onCerrar={() => setPerfil(false)} />}`. Encabezado: `onPerfil={() => setPerfil(true)}`, `onUsuarios={() => cambiarVista('usuarios')}`.

- [ ] **Step 4: Compilar y probar** — crear un usuario, asignarle temporal (se ve una vez), entrar con él, cambiar contraseña, ver la bitácora.

- [ ] **Step 5: Revisión** — `npm test` pasa.

---

## Parte B — Cotizador fase 2

### Task 10: Backend del cotizador con sesión, ERP, vehículo, accesorios y servicios

**Files:**
- Modify: `server/cotizaciones.js`, `server/rutas/cotizador.js`, `server/catalogos.js`
- Modify: `server/test/cotizaciones.test.js`

**Interfaces:**
- Consumes: `req.sesion` (`{usuario: UsuarioPublico, sucursalId}`), `erp.buscarClientesERP`, `erp.vehiculosCliente`, `erp.categoriaCliente`, `catalogos.sucursales()`.
- Produces:
  - `validarEncabezado(b) → {ok, errores} | {ok:true, datos}` donde `datos.partidas = Array<{tipo:'llanta'|'accesorio', clave, cantidad} | {tipo:'servicio', descripcion, cantidad, precio}>`, `datos.vehiculo = {placas, marca, modelo, anio, color} | null`, `datos.km: number|null`, `datos.observaciones: string`, `datos.cliente = {clave, nombre, razon, rfc, email, telefono}`.
  - `calcular({partidas, categoria, diasCredito, sucursal}) → {lineas: Array<Linea>, faltantes, totales}` con `Linea.tipo`.
  - `guardar(body, sesion) → {estado, cotizacion?|errores?}`; `obtener(id, sesion?) → Cotizacion|null` (si `sesion`, valida acceso); `listar(filtros, sesion)`; `descartar(id, motivo, sesion)`; `autorizar(id, sesion) → {estado, cotizacion?|error?}`; `puedeVer(c, sesion)`, `puedeEditar(c, sesion)`.
  - Rutas: `GET /api/erp/clientes?q=`, `GET /api/erp/clientes/:clave/vehiculos`, `POST /api/cotizaciones/:id/autorizar`; se eliminan `GET /api/asesores`, `/api/asesores/:login`, `/api/clientes`, `/api/clientes/:clave`.
  - `catalogos.CLASES` agrega `{ id: 'accesorios', nombre: 'Accesorios', icono: 'wrench', gruclas: ['L'], oculta: true }` y `obtenerCatalogos` no envía las `oculta`.

- [ ] **Step 1: Pruebas que fallan** (agregar a `server/test/cotizaciones.test.js`; la constante `base` cambia)

```js
const base = {
  categoria: 1, diasCredito: 0, fuente: 'mostrador',
  cliente: { clave: 0, nombre: 'PRUEBA AUTOMATICA' }, partidas: [{ tipo: 'llanta', clave: 'BLT-758', cantidad: 2 }],
};
const sesionAsesor = { usuario: { id: 999100, clave: 'PRUEBA_COT', nombreCompleto: 'Prueba Cotizador', rol: 'asesor', sucursales: [{ sucursalId: 2, clavePiso: 99 }] }, sucursalId: 2 };

test('validación del encabezado', () => {
  const r = cot.validarEncabezado({ categoria: 99, diasCredito: 7, partidas: [] });
  assert.strictEqual(r.ok, false);
  assert.deepStrictEqual(Object.keys(r.errores).sort(), ['categoria', 'cliente', 'diasCredito', 'partidas']);
  assert.strictEqual(cot.validarEncabezado(base).ok, true);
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
```

(Eliminar la prueba vieja que dependía de `registra: 'luish'`/`asesorPorLogin`; ajustar `guardar` en las pruebas existentes a `cot.guardar(body, sesionAsesor)`.)

- [ ] **Step 2: Correr** — FAIL.

- [ ] **Step 3: `server/cotizaciones.js` — validación**

Cambiar el import: `const erp = require('./erp');` y `const { CATEGORIAS, sucursales } = require('./catalogos');` (quitar `asesorPorLogin, detalleCliente`). Reemplazar `validarEncabezado`:

```js
const TIPOS = ['llanta', 'accesorio', 'servicio'];

function limpiarPartida(p = {}) {
  const tipo = TIPOS.includes(p.tipo) ? p.tipo : 'llanta';
  const cantidad = parseInt(p.cantidad, 10);
  if (tipo === 'servicio') {
    return { tipo, descripcion: txt(p.descripcion, 100), cantidad, precio: Math.round((Number(p.precio) || 0) * 100) / 100 };
  }
  return { tipo, clave: txt(p.clave, 7).toUpperCase(), cantidad };
}
const partidaValida = (p) => Number.isInteger(p.cantidad) && p.cantidad >= 1 && p.cantidad <= 9999 &&
  (p.tipo === 'servicio' ? p.descripcion && p.precio > 0 && p.precio <= 999999 : !!p.clave);

function validarEncabezado(b = {}) {
  const e = {};
  const categoria = parseInt(b.categoria, 10);
  if (!CATEGORIAS.some(c => c.id === categoria)) e.categoria = 'Categoría inválida';
  const diasCredito = parseInt(b.diasCredito, 10);
  if (!CREDITOS.includes(diasCredito)) e.diasCredito = 'Días de crédito inválidos';
  const cliente = b.cliente || {};
  const clienteNombre = txt(cliente.nombre, 90);
  if (!clienteNombre) e.cliente = 'Elige un cliente o "Cliente de mostrador"';
  const email = txt(cliente.email, 100);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = 'Correo inválido';
  const partidas = (Array.isArray(b.partidas) ? b.partidas : []).map(limpiarPartida);
  if (!partidas.length) e.partidas = 'Agrega al menos una partida';
  else if (partidas.length > MAX_PARTIDAS) e.partidas = `Máximo ${MAX_PARTIDAS} partidas`;
  else if (partidas.some(p => !partidaValida(p))) e.partidas = 'Revisa las partidas: cantidades de 1 a 9,999 y los servicios con descripción y precio';
  const v = b.vehiculo || null;
  const vehiculo = v && txt(v.placas, 15) ? {
    placas: txt(v.placas, 15).toUpperCase().replace(/\s+/g, ''), marca: txt(v.marca, 50), modelo: txt(v.modelo, 60),
    anio: parseInt(v.anio, 10) || 0, color: txt(v.color, 30),
  } : null;
  const km = String(b.km ?? '').replace(/[^\d]/g, '') ? Math.min(parseInt(String(b.km).replace(/[^\d]/g, ''), 10), 9999999) : null;
  if (Object.keys(e).length) return { ok: false, errores: e };
  return { ok: true, datos: {
    id: parseInt(b.id, 10) || null, categoria, diasCredito, motivoCondiciones: txt(b.motivoCondiciones, 300),
    cliente: { clave: parseInt(cliente.clave, 10) || 0, nombre: clienteNombre, razon: txt(cliente.razon, 150), rfc: txt(cliente.rfc, 20).toUpperCase(),
      email, telefono: txt(cliente.telefono, 25) },
    fuente: ['erp', 'manual', 'mostrador'].includes(b.fuente) ? b.fuente : 'manual',
    notas: txt(b.notas, 500), partidas, vehiculo, km, observaciones: txt(b.observaciones, 500),
  } };
}
```

- [ ] **Step 4: `calcular` con tipos**

```js
async function calcular({ partidas, categoria, diasCredito, sucursal }) {
  const articulos = partidas.filter(p => p.tipo !== 'servicio');
  const cantidades = new Map();
  for (const p of articulos) cantidades.set(p.clave, { tipo: cantidades.get(p.clave)?.tipo || p.tipo, cantidad: (cantidades.get(p.clave)?.cantidad || 0) + p.cantidad });
  const claves = [...cantidades.keys()];
  const r = claves.length
    ? await buscarArticulos({ claves: claves.join(','), categ: categoria, cred: diasCredito, conExistencia: 'true', limit: 200 })
    : { articulos: [] };
  const porClave = new Map(r.articulos.map(a => [a.clave, a]));
  const lineas = [], faltantes = [];
  claves.forEach(clave => {
    const a = porClave.get(clave);
    if (!a) { faltantes.push(clave); return; }
    const { tipo, cantidad } = cantidades.get(clave);
    lineas.push({
      tipo: a.grupo?.clase === 'L' ? 'accesorio' : tipo, clave, descripcion: a.descripcion, marca: a.marca, imagen: a.imagen, status: a.status, cantidad,
      grupo: a.grupo, mspn: a.mspn, existenciaSucursal: a.existencias[sucursal] || 0, existenciaRed: a.totalRed,
      precio: a.precio, importe: r2(a.precio.pneto * cantidad),
    });
  });
  partidas.filter(p => p.tipo === 'servicio').forEach(p => {
    const iva = r2(p.precio * 0.16);
    lineas.push({ tipo: 'servicio', clave: '', descripcion: p.descripcion, cantidad: p.cantidad,
      precio: { lista: p.precio, descuento: 0, promocion: 0, nc: 0, ncinf: 0, pventa: p.precio, iva, pneto: r2(p.precio + iva), usd: false },
      importe: r2((p.precio + iva) * p.cantidad) });
  });
  const subtotal = r2(lineas.reduce((s, l) => s + l.precio.pventa * l.cantidad, 0));
  const iva = r2(lineas.reduce((s, l) => s + l.precio.iva * l.cantidad, 0));
  return { lineas, faltantes, totales: { subtotal, iva, total: r2(subtotal + iva), piezas: lineas.reduce((s, l) => s + l.cantidad, 0) } };
}
```

- [ ] **Step 5: Candado de condiciones con la sesión**

```js
/**
 * Candado de condiciones (servidor): la sucursal y el asesor salen de la SESIÓN;
 * las condiciones del cliente se vuelven a pedir al ERP de esa sucursal.
 */
async function condicionesAutorizadas(d, sesion) {
  const sucursalId = sesion.sucursalId;
  const suc = (await sucursales()).find(s => s.id === sucursalId);
  if (!suc) return { error: { sucursal: 'Elige tu sucursal de trabajo' } };
  let erpCat = 1, erpCred = 0, fuente = 'mostrador';
  if (d.cliente.clave) {
    const c = await erp.categoriaCliente(sucursalId, d.cliente.clave);   // null = no registrado en esta sucursal
    if (c) { erpCat = c.categoria; erpCred = c.diasCredito; fuente = 'erp'; }
  }
  const especiales = d.categoria !== erpCat || d.diasCredito !== erpCred;
  if (especiales && !d.motivoCondiciones) {
    return { error: { condiciones: 'Las condiciones no coinciden con las del ERP de tu sucursal. Escribe el motivo para solicitarlas como condiciones especiales.' } };
  }
  const acceso = sesion.usuario.sucursales.find(s => s.sucursalId === sucursalId) || {};
  return { suc, erpCat, erpCred, especiales, fuente: especiales ? 'manual' : fuente, clavePiso: acceso.clavePiso || 0 };
}
```

- [ ] **Step 6: `guardar`, `obtener`, `listar`, `descartar`, `autorizar`, permisos**

```js
const esGerente = (s) => s && (s.usuario.rol === 'gerente' || s.usuario.rol === 'admin');
function puedeVer(c, sesion) {
  if (!sesion) return false;
  const u = sesion.usuario;
  if (u.rol === 'admin') return true;
  if (c.usuarioId === u.id) return true;
  return u.rol === 'gerente' && u.sucursales.some(s => s.sucursalId === c.sucursalId);
}
const puedeEditar = (c, sesion) => !!sesion && (sesion.usuario.rol === 'admin' || c.usuarioId === sesion.usuario.id);

async function guardar(body, sesion) {
  const v = validarEncabezado(body);
  if (!v.ok) return { estado: 400, errores: v.errores };
  const d = v.datos;
  const cond = await condicionesAutorizadas(d, sesion);
  if (cond.error) return { estado: 400, errores: cond.error };
  d.sucursal = cond.suc.clave;
  const calc = await calcular(d);
  if (calc.faltantes.length) return { estado: 400, errores: { partidas: `No existen: ${calc.faltantes.join(', ')}` } };
  const u = sesion.usuario;
  const veh = d.vehiculo || {};
  const enc = [d.sucursal, u.clave, d.cliente.clave, d.cliente.nombre, d.cliente.rfc, d.cliente.email, d.cliente.telefono,
    d.categoria, d.diasCredito, cond.fuente, cond.suc.id, cond.erpCat, cond.erpCred, cond.especiales ? 1 : 0,
    cond.especiales ? d.motivoCondiciones : '', calc.totales.subtotal, calc.totales.iva, calc.totales.total, d.notas,
    u.id, cond.clavePiso, txt(u.nombreCompleto, 90), d.cliente.razon, veh.placas || '', veh.marca || '', veh.modelo || '', veh.anio || 0,
    veh.color || '', d.km, d.observaciones];
  const COLS = `sucursal=?, registra=?, cliente_clave=?, cliente_nombre=?, cliente_rfc=?, cliente_email=?, cliente_telefono=?, categoria=?,
    dias_credito=?, condiciones_fuente=?, sucursal_id=?, erp_categoria=?, erp_dias_credito=?, condiciones_especiales=?, motivo_condiciones=?,
    subtotal=?, iva=?, total=?, notas=?, usuario_id=?, asesor_clave_piso=?, asesor_nombre=?, cliente_razon=?, veh_placas=?, veh_marca=?,
    veh_modelo=?, veh_anio=?, veh_color=?, veh_km=?, observaciones=?`;
  let id = d.id;
  if (id) {
    const [ex] = await db.escribirLocal('SELECT estado, usuario_id, sucursal_id FROM sn_cotizacion WHERE id = ?', [id]);
    if (!ex) return { estado: 404, errores: { id: 'La cotización no existe' } };
    if (!puedeEditar({ usuarioId: ex.usuario_id, sucursalId: ex.sucursal_id }, sesion)) return { estado: 403, errores: { id: 'Solo quien la hizo puede modificarla' } };
    if (ex.estado === 'vendida' || ex.estado === 'cancelada') return { estado: 409, errores: { id: `La cotización está ${ex.estado}; ya no se puede modificar` } };
    await db.escribirLocal(`UPDATE sn_cotizacion SET ${COLS}, autorizada=0, autorizo='', autorizo_usuario_id=0, autorizada_en=NULL, actualizada=NOW() WHERE id = ?`, [...enc, id]);
    await db.escribirLocal('DELETE FROM sn_cotizacion_detalle WHERE cotizacion_id = ?', [id]);
  } else {
    const r = await db.escribirLocal(`INSERT INTO sn_cotizacion SET fecha=NOW(), estado='guardada', actualizada=NOW(), ${COLS}`, enc);
    id = r.insertId;
  }
  const filas = calc.lineas.map((l, i) => [id, i + 1, l.tipo, l.clave, txt(l.descripcion, 100), l.cantidad, l.precio.lista, l.precio.descuento,
    l.precio.promocion, l.precio.nc, l.precio.pventa, l.precio.iva, l.precio.pneto, l.importe]);
  await db.escribirLocal(
    `INSERT INTO sn_cotizacion_detalle (cotizacion_id, linea, tipo, almcve, descripcion, cantidad, precio_lista, descuento, promocion, nc,
       precio_venta, iva, precio_neto, importe) VALUES ?`, [filas]);
  return { estado: d.id ? 200 : 201, cotizacion: await obtener(id) };
}
```

En `obtener(id, sesion)`: después de leer la fila, `if (sesion && !puedeVer({ usuarioId: c.usuario_id, sucursalId: c.sucursal_id }, sesion)) return null;` y agregar al objeto devuelto:

```js
    usuarioId: c.usuario_id, sucursalId: c.sucursal_id,
    asesor: { nombre: c.asesor_nombre || String(c.registra).trim(), clavePiso: c.asesor_clave_piso },
    vehiculo: c.veh_placas ? { placas: c.veh_placas, marca: c.veh_marca, modelo: c.veh_modelo, anio: c.veh_anio, color: c.veh_color } : null,
    km: c.veh_km, observaciones: c.observaciones,
```

`cliente` agrega `razon: c.cliente_razon`; `auditoria.autorizo` usa `String(c.autorizo || '').trim()` (ya existe); cada línea agrega `tipo: String(x.tipo || 'llanta')`.

`listar(filtros, sesion)`: reemplazar el filtro por `registra` con permisos:

```js
async function listar({ q, limit, especiales, mias } = {}, sesion) {
  const cond = ['1=1'], p = [];
  const u = sesion.usuario;
  if (u.rol === 'asesor' || String(mias) === '1') { cond.push('usuario_id = ?'); p.push(u.id); }
  else if (u.rol === 'gerente') {
    const ids = u.sucursales.map(s => s.sucursalId);
    cond.push(ids.length ? `sucursal_id IN (${ids.map(() => '?').join(',')})` : '0'); p.push(...ids);
  }
  if (String(especiales) === '1') cond.push('condiciones_especiales = 1');
  const t = txt(q, 60);
  if (t) { cond.push('(cliente_nombre LIKE ? OR cliente_rfc LIKE ? OR veh_placas LIKE ? OR id = ?)'); p.push('%' + t + '%', '%' + t + '%', '%' + t + '%', parseInt(t.replace(/\D/g, ''), 10) || -1); }
  const filas = await db.escribirLocal(
    `SELECT c.*, (SELECT SUM(cantidad) FROM sn_cotizacion_detalle d WHERE d.cotizacion_id = c.id) AS piezas
     FROM sn_cotizacion c WHERE ${cond.join(' AND ')} ORDER BY c.id DESC LIMIT ?`, [...p, Math.min(parseInt(limit, 10) || 100, 300)]);
  return filas.map(c => ({ id: c.id, folio: folio(c), fecha: c.fecha, sucursal: String(c.sucursal).trim(), registra: c.asesor_nombre || String(c.registra).trim(),
    cliente: c.cliente_nombre, placas: c.veh_placas, total: Number(c.total), piezas: Number(c.piezas) || 0, estado: String(c.estado).trim(),
    especiales: !!c.condiciones_especiales, autorizada: !!c.autorizada }));
}
```

`descartar(id, motivo, sesion)`: leer `usuario_id, sucursal_id`; si `!puedeEditar(...)` → `{ estado: 403, error: 'Solo quien la hizo puede descartarla' }`; resto igual; `obtener(id, sesion)`.

```js
async function autorizar(id, sesion) {
  const [c] = await db.escribirLocal('SELECT id, estado, sucursal_id, condiciones_especiales FROM sn_cotizacion WHERE id = ?', [parseInt(id, 10) || 0]);
  if (!c) return { estado: 404, error: 'La cotización no existe' };
  const u = sesion.usuario;
  if (!(u.rol === 'admin' || (u.rol === 'gerente' && u.sucursales.some(s => s.sucursalId === c.sucursal_id)))) {
    return { estado: 403, error: 'Solo el gerente de la sucursal puede autorizar' };
  }
  if (!c.condiciones_especiales) return { estado: 409, error: 'Esta cotización no tiene condiciones especiales' };
  if (String(c.estado).trim() === 'cancelada') return { estado: 409, error: 'La cotización está descartada' };
  await db.escribirLocal('UPDATE sn_cotizacion SET autorizada = 1, autorizo = ?, autorizo_usuario_id = ?, autorizada_en = NOW(), actualizada = NOW() WHERE id = ?',
    [txt(u.clave, 20), u.id, c.id]);
  return { estado: 200, cotizacion: await obtener(c.id, sesion) };
}
```

Exportar: `module.exports = { validarEncabezado, calcular, guardar, obtener, listar, marcarEnviada, descartar, autorizar, puedeVer, puedeEditar, folio, CREDITOS };`

- [ ] **Step 7: Rutas** (`server/rutas/cotizador.js`)

Imports: `const erp = require('../erp');` (quitar `clientes`). Eliminar las rutas `/asesores`, `/asesores/:login`, `/clientes`, `/clientes/:clave`. Agregar:

```js
  const sucActiva = (req) => req.sesion.sucursalId;
  const exigeSucursal = (req, res, next) => (sucActiva(req) ? next() : res.status(400).json({ error: 'Elige tu sucursal de trabajo' }));

  r.get('/erp/clientes', s, exigeSucursal, async (req, res) => {
    try { res.json({ clientes: await erp.buscarClientesERP(sucActiva(req), req.query.q) }); }
    catch (e) { res.status(502).json({ error: 'No se pudo consultar el ERP de tu sucursal: ' + e.message }); }
  });
  r.get('/erp/clientes/:clave/vehiculos', s, exigeSucursal, async (req, res) => {
    try { res.json({ vehiculos: await erp.vehiculosCliente(sucActiva(req), req.params.clave) }); }
    catch (e) { res.status(502).json({ error: 'No se pudo consultar el ERP de tu sucursal: ' + e.message }); }
  });
  r.post('/cotizaciones/:id/autorizar', s, async (req, res) => {
    try { const { estado, ...resto } = await cot.autorizar(req.params.id, req.sesion); res.status(estado).json(resto); }
    catch (e) { fallo(res, e, 'autorizar'); }
  });
```

Ajustar llamadas: `/cotizaciones/calcular` limpia partidas con tipo (aceptar `{tipo, clave, cantidad, descripcion, precio}` y pasar por `cot.validarEncabezado({...b, cliente:{nombre:'x'}})` o una función `limpiarPartidas` exportada) y usa `sucursal` = clave de la sucursal activa de la sesión; `guardar` → `cot.guardar({ ...(req.body || {}), id }, req.sesion)`; `listar` → `cot.listar(req.query, req.sesion)`; `obtener`/PDF/correo → `cot.obtener(req.params.id, req.sesion)` (null → 404); `descartar` → `cot.descartar(id, motivo, req.sesion)`. `extrasPdf(c)` toma el asesor de `usuarios.porId(c.usuarioId)` (perfil) en lugar de `asesorPorLogin`. Exportar `limpiarPartida` desde `cotizaciones.js` para `/calcular`:

```js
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
```

(Agregar `limpiarPartida, partidaValida` al `module.exports` de `cotizaciones.js`.)

- [ ] **Step 8: Clase oculta "Accesorios"** (`server/catalogos.js`)

En `CLASES` agregar `{ id: 'accesorios', nombre: 'Accesorios', icono: 'wrench', gruclas: ['L'], oculta: true }`; en `obtenerCatalogos`: `clases: CLASES.filter(c => !c.oculta).map(...)`.

- [ ] **Step 9: Correr** — `node --test server/test/cotizaciones.test.js` → PASS; `npm test` → todas pasan.

---

### Task 11: PDF con vehículo, servicios, firma del perfil y leyendas

**Files:**
- Modify: `server/cotizacionPdf.js`, `server/textos-cotizacion.js`
- Test: `server/test/cotizaciones.test.js`

**Interfaces:**
- Consumes: `Cotizacion` de Task 10 (`vehiculo`, `km`, `observaciones`, `lineas[].tipo`, `asesor`), `extra.asesor` = `UsuarioPublico` (perfil).

- [ ] **Step 1: Prueba que falla**

```js
test('PDF con vehículo, servicio y leyendas', async () => {
  const c = {
    id: 7, folio: 'COT-CEL-000007', fecha: '2026-10-19 10:00:00', sucursal: 'CEL', registra: 'X', estado: 'guardada', notas: '',
    cliente: { clave: 28290, nombre: 'SAGARPA', rfc: 'SAG010711M59', email: '', telefono: '' }, categoria: 21, categoriaNombre: 'Licitaciones nivel 2',
    diasCredito: 30, fuente: 'erp', auditoria: { especiales: false }, asesor: { nombre: 'CHRISTIAN TOVAR RAMIREZ' },
    vehiculo: { placas: 'GMT6637', marca: 'VW', modelo: 'POINTER', anio: 2004, color: 'BLANCO' }, km: 84488, observaciones: 'Económico 282',
    totales: { subtotal: 400, iva: 64, total: 464, piezas: 1 },
    lineas: [{ tipo: 'servicio', clave: '', descripcion: 'ALINEACION', cantidad: 1, importe: 464,
      precio: { lista: 400, descuento: 0, promocion: 0, nc: 0, pventa: 400, iva: 64, pneto: 464 } }],
  };
  const pdf = await generarPdf(c, { nombreSucursal: 'Celaya', asesor: { nombreCompleto: 'Christian Tovar Ramírez', puesto: 'Asesor de servicio', telefono: '(461) 612 9888', extension: '7111', celular: '461 118 3219', correo: 'christian.tovar@mni.com.mx' }, articulos: new Map() });
  assert.ok(pdf.length > 2000);
});
```

- [ ] **Step 2: Correr** — puede fallar por `l.tipo`/`c.vehiculo` no manejados o simplemente pasar sin mostrarlos; revisar el PDF a ojo en el Step 5.

- [ ] **Step 3: Textos** (`server/textos-cotizacion.js`)

```js
  leyendas: [
    v('COTIZACION_GARANTIA', 'Garantía de 90 días ante defecto de fábrica.'),
    'Precios sujetos a cambio sin previo aviso.',
  ].filter(Boolean),
```

- [ ] **Step 4: Cambios en `server/cotizacionPdf.js`**

1. En el recuadro de cliente, agregar (después del RFC) la línea del vehículo y km:

```js
    const veh = c.vehiculo;
    if (veh) lineasCliente.push([`Vehículo: ${[veh.marca, veh.modelo, veh.anio || ''].filter(Boolean).join(' ')}, placas ${veh.placas}${c.km ? `, ${Number(c.km).toLocaleString('es-MX')} km` : ''}`, false]);
    if (c.observaciones) lineasCliente.push([`Observaciones: ${c.observaciones}`, false]);
```

(usar el nombre real del arreglo de líneas del recuadro de cliente en el código: es el que se pasa a `caja(X, 'Cliente', …)`).

2. En la tabla de partidas, recorrer por grupo con un renglón separador:

```js
    const GRUPOS = [['llanta', 'Llantas'], ['accesorio', 'Accesorios'], ['servicio', 'Servicios']];
    for (const [tipo, titulo] of GRUPOS) {
      const del = c.lineas.filter(l => (l.tipo || 'llanta') === tipo);
      if (!del.length) continue;
      if (GRUPOS.filter(([t]) => c.lineas.some(l => (l.tipo || 'llanta') === t)).length > 1) {
        doc.font('Helvetica-Bold').fontSize(9).fillColor(AZUL).text(titulo, X + 4, y + 4); y += 16;
      }
      for (const l of del) { /* cuerpo actual del renglón; si l.tipo === 'servicio': sin foto ni disponibilidad, descripción completa */ }
    }
```

En el renglón: si `l.tipo === 'servicio'` no se pide miniatura ni `extra.articulos.get(l.clave)`, y la descripción va en negritas sin medida.

3. Leyendas: agregar `...textos.leyendas` al principio del arreglo `condiciones` de la columna izquierda.

4. Firma del asesor: reemplazar `[X, asesor.nombre || c.registra, 'Asesor de ventas']` por

```js
    const a = extra.asesor || {};
    const rolAsesor = [a.puesto || 'Asesor de servicio', a.telefono && `Tel. ${a.telefono}${a.extension ? ` ext. ${a.extension}` : ''}`,
      a.celular && `Cel. ${a.celular}`, a.correo].filter(Boolean).join('  ·  ');
    // …[X, a.nombreCompleto || (c.asesor && c.asesor.nombre) || c.registra, rolAsesor]…
```

5. Encabezado de sucursal: si `textos.sucursales[c.sucursal]` existe, imprimir `direccion` y `telefono` debajo del nombre de la sucursal (ya está previsto; verificar que use `c.sucursal`).

- [ ] **Step 5: Correr y revisar a ojo**

Run: `node --test server/test/cotizaciones.test.js` → PASS. Generar uno real: `node -e "..."` o desde la app (PDF de una cotización con vehículo y servicio) y abrirlo: vehículo, km, observaciones, bloques Llantas/Servicios, firma con contacto, leyendas.

- [ ] **Step 6: Revisión** — `npm test` pasa.

---

### Task 12: Frontend del cotizador fase 2

**Files:**
- Modify: `frontend/src/cotizacionEstado.js`, `frontend/src/components/Cotizador.jsx`, `frontend/src/api.js`, `frontend/src/index.css`

**Interfaces:**
- Consumes: `useSesion().yo`, `api.clientesERP(q)`, `api.vehiculosERP(clave)`, `api.autorizarCotizacion(id)`; `cotiz` con `partidas` que llevan `tipo` e `id` local.
- Produces: estado de cotización con `vehiculo`, `sinVehiculo`, `km`, `observaciones`; acciones `agregar(a, cantidad, tipo)`, `agregarServicio({descripcion, cantidad, precio})`, `cambiarPartida(id, cambios)`, `quitar(id)`.

- [ ] **Step 1: `api.js`**

```js
  clientesERP: (q, signal) => pedir('/api/erp/clientes?' + qs({ q }), { signal }),
  vehiculosERP: (clave) => pedir(`/api/erp/clientes/${encodeURIComponent(clave)}/vehiculos`),
  autorizarCotizacion: (id) => pedir(`/api/cotizaciones/${id}/autorizar`, json('POST')),
```

(eliminar `asesor`, `asesores`, `clientes`, `cliente`).

- [ ] **Step 2: `cotizacionEstado.js`**

```js
const vacia = () => ({ id: null, folio: null, estado: null, motivoCancelacion: '', partidas: [], cliente: null, categoria: 1, diasCredito: 0, fuente: 'mostrador', notas: '',
  erpCategoria: 1, erpDiasCredito: 0, especial: false, motivoCondiciones: '', auditoria: null,
  vehiculo: null, sinVehiculo: false, km: '', observaciones: '' })
const idLocal = () => Math.random().toString(36).slice(2, 10)
```

y reemplazar las acciones de partidas:

```js
  const agregar = useCallback((a, cantidad = 1, tipo) => setCot(c => {
    const t = tipo || (a.grupo?.clase === 'L' ? 'accesorio' : 'llanta')
    const i = c.partidas.findIndex(p => p.tipo !== 'servicio' && p.clave === a.clave)
    const partidas = [...c.partidas]
    if (i >= 0) partidas[i] = { ...partidas[i], cantidad: partidas[i].cantidad + cantidad }
    else partidas.push({ id: idLocal(), tipo: t, clave: a.clave, cantidad, descripcion: a.descripcion, imagen: a.imagen })
    return { ...c, partidas }
  }), [])
  const agregarServicio = useCallback((s) => setCot(c => ({ ...c, partidas: [...c.partidas, { id: idLocal(), tipo: 'servicio', descripcion: s.descripcion, cantidad: s.cantidad, precio: s.precio }] })), [])
  const cambiarPartida = useCallback((id, cambios) => setCot(c => ({ ...c, partidas: c.partidas.map(p => (p.id === id ? { ...p, ...cambios } : p)) })), [])
  const cambiarCantidad = useCallback((id, cantidad) => cambiarPartida(id, { cantidad: Math.max(1, Math.min(9999, cantidad || 1)) }), [cambiarPartida])
  const quitar = useCallback((id) => setCot(c => ({ ...c, partidas: c.partidas.filter(p => p.id !== id) })), [])
```

Al leer de `localStorage`, asignar `id` y `tipo` a partidas viejas: en `leer()`, `partidas: (g.partidas || []).map(p => ({ id: p.id || idLocal(), tipo: p.tipo || 'llanta', ...p }))`. `cargar(guardada)` mapea `lineas` a `{ id: idLocal(), tipo: l.tipo, clave: l.clave, cantidad: l.cantidad, descripcion: l.descripcion, precio: l.tipo === 'servicio' ? l.precio.pventa : undefined }` y copia `vehiculo`, `km`, `observaciones`. `enCotizacion(clave)` filtra `p.tipo !== 'servicio'`. Eliminar `leerRegistra/guardarRegistra` y sus usos.

- [ ] **Step 3: `Cotizador.jsx` — quitar el selector provisional y usar la sesión**

1. Eliminar `ElegirAsesor`, `registra`, `setRegistra`, `asesor`, `errAsesor` y la tarjeta "1 ¿Quién cotiza?". En su lugar, una tarjeta informativa:

```jsx
  const { yo } = useSesion()
  const suc = yo?.sucursales.find(s => s.sucursalId === yo.sucursalId)
  const sucursal = suc?.clave || ''
  const nomSuc = suc?.nombre || ''
  // …
          <section className="cz-card">
            <h3><span className="paso">1</span>Cotiza</h3>
            <span className="cz-asesor">{yo.usuario.nombreCompleto}, sucursal {nomSuc}</span>
            {!suc?.clavePiso && <div className="d-meta">Sin clave de asesor de piso en esta sucursal; pídele al administrador que la registre.</div>}
          </section>
```

2. `SelectorCliente` usa `api.clientesERP(q)` (sin cartera). Al elegir:

```jsx
  const elegir = (c) => {
    cambiar({ cliente: { clave: c.clave, nombre: c.nombre, razon: c.razon, rfc: c.rfc, email: c.email, telefono: c.telefono, agente: c.agente },
      categoria: c.categoria, diasCredito: c.diasCredito, fuente: 'erp', erpCategoria: c.categoria, erpDiasCredito: c.diasCredito,
      especial: false, motivoCondiciones: '', vehiculo: null, sinVehiculo: false })
    setQ(''); setRes(null)
  }
```

Resultados: `{c.nombre}` + `Clave {c.clave}, {c.rfc}, {nomCat(c.categoria)}, {c.diasCredito ? `${c.diasCredito} días` : 'contado'}`. Mensaje vacío: "No está en el ERP de {nomSuc}. Usa 'Cliente de mostrador'." Quitar "Solo mi cartera".

3. Nuevo componente `Vehiculo` (tarjeta "3 Vehículo") debajo de Cliente cuando hay cliente:

```jsx
function Vehiculo({ cot, cambiar }) {
  const [lista, setLista] = useState(null)
  const [error, setError] = useState('')
  const clave = cot.cliente && !cot.cliente.mostrador ? cot.cliente.clave : 0
  useEffect(() => {
    if (!clave) { setLista([]); return }
    setLista(null); setError('')
    api.vehiculosERP(clave).then(r => setLista(r.vehiculos)).catch(e => { setError(e.message); setLista([]) })
  }, [clave])
  const v = cot.vehiculo
  return (
    <section className="cz-card">
      <h3><span className="paso">3</span>Vehículo</h3>
      {v ? (
        <div className="cz-cliente"><div className="cz-cli-top">
          <div><b>{[v.marca, v.modelo, v.anio || ''].filter(Boolean).join(' ')}</b><div className="d-meta">Placas {v.placas}{v.color ? `, ${v.color}` : ''}</div></div>
          <button className="btn" onClick={() => cambiar({ vehiculo: null })}><X />Cambiar</button>
        </div></div>
      ) : cot.sinVehiculo ? (
        <div className="cz-cli-top"><span className="d-meta">Sin vehículo (llantas sueltas)</span><button className="more" onClick={() => cambiar({ sinVehiculo: false })}>Elegir vehículo</button></div>
      ) : (
        <>
          {lista === null && <div className="skel" style={{ height: 50 }} />}
          {error && <div className="callout bad"><span>{error}</span></div>}
          {lista && lista.length > 0 && (
            <div className="cz-resultados">{lista.map(x => (
              <button key={x.placas + x.modelo + x.anio} className="cz-res" onClick={() => cambiar({ vehiculo: x, sinVehiculo: false })}>
                <b>{x.placas}</b><span className="d-meta">{[x.marca, x.modelo, x.anio || '', x.color].filter(Boolean).join(' ')}</span>
              </button>))}</div>
          )}
          {lista && lista.length === 0 && !error && <div className="d-meta">El cliente no tiene vehículos registrados en el ERP. Si es un vehículo nuevo, regístralo en la app de servicio.</div>}
          <button className="more" onClick={() => cambiar({ sinVehiculo: true, vehiculo: null })}>Sin vehículo (llantas sueltas)</button>
        </>
      )}
      <div className="cz-cond" style={{ marginTop: 10 }}>
        <label className="fl">Kilometraje<input value={cot.km} inputMode="numeric" onChange={(e) => cambiar({ km: e.target.value.replace(/[^\d]/g, '').slice(0, 7) })} placeholder="Opcional" /></label>
        <label className="fl">Observaciones<input value={cot.observaciones} onChange={(e) => cambiar({ observaciones: e.target.value })} maxLength={500} placeholder="Económico, notas del vehículo" /></label>
      </div>
    </section>
  )
}
```

4. `AgregarRapido` con pestañas "Llantas | Accesorios | Servicio":

```jsx
function AgregarRapido({ cot, agregar, agregarServicio, sucursal }) {
  const [modo, setModo] = useState('llantas')
  const [q, setQ] = useState('')
  const [res, setRes] = useState([])
  const [srv, setSrv] = useState({ descripcion: '', cantidad: 1, precio: '' })
  const qd = useDebounce(q)
  useEffect(() => {
    if (modo === 'servicio' || qd.trim().length < 2) { setRes([]); return }
    const ctl = new AbortController()
    api.buscar({ q: qd.trim(), limit: 8, categ: cot.categoria, cred: cot.diasCredito, suc: sucursal, clase: modo === 'accesorios' ? 'accesorios' : '' }, ctl.signal)
      .then(r => setRes(r.articulos)).catch(() => {})
    return () => ctl.abort()
  }, [qd, modo, cot.categoria, cot.diasCredito, sucursal])
  const okSrv = srv.descripcion.trim() && Number(srv.precio) > 0 && Number(srv.cantidad) >= 1
  return (
    <div className="cz-agregar">
      <div className="cz-modos" role="tablist">
        {[['llantas', 'Llantas'], ['accesorios', 'Accesorios'], ['servicio', 'Servicio']].map(([v, n]) =>
          <button key={v} role="tab" aria-selected={modo === v} className={modo === v ? 'on' : ''} onClick={() => { setModo(v); setQ(''); setRes([]) }}>{n}</button>)}
      </div>
      {modo !== 'servicio' ? (
        <div className="qbox chica"><Plus className="ic-18" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={modo === 'accesorios' ? 'Agregar accesorio: válvula, parche, clave…' : 'Agregar llanta: medida, clave o modelo'} />
        </div>
      ) : (
        <div className="cz-servicio">
          <input value={srv.descripcion} maxLength={100} onChange={(e) => setSrv({ ...srv, descripcion: e.target.value })} placeholder="Servicio: balanceo, montaje, alineación…" />
          <input value={srv.cantidad} inputMode="numeric" onChange={(e) => setSrv({ ...srv, cantidad: e.target.value.replace(/\D/g, '') })} aria-label="Cantidad" />
          <input value={srv.precio} inputMode="decimal" onChange={(e) => setSrv({ ...srv, precio: e.target.value.replace(/[^\d.]/g, '') })} placeholder="Precio sin IVA" />
          <button className="btn blue" disabled={!okSrv} onClick={() => { agregarServicio({ descripcion: srv.descripcion.trim(), cantidad: parseInt(srv.cantidad, 10), precio: Math.round(Number(srv.precio) * 100) / 100 }); setSrv({ descripcion: '', cantidad: 1, precio: '' }) }}><Plus />Agregar</button>
          <span className="d-meta">Precio capturado por el asesor (provisional, sin catálogo).</span>
        </div>
      )}
      {res.length > 0 && (/* lista actual de resultados; onClick: agregar(a, 1, modo === 'accesorios' ? 'accesorio' : undefined) */ null)}
    </div>
  )
}
```

(Conservar el bloque de resultados existente, cambiando solo el `onClick`.)

5. Tabla de partidas: `key={p.id}`; para `p.tipo === 'servicio'` mostrar descripción con etiqueta `<span className="tag">Servicio</span>`, existencia "—", precio y desglose de `l` igual; `cambiarCantidad(p.id, …)`, `quitar(p.id)`. Buscar la línea calculada así: servicios por orden (`lineasServicio[i]`) y artículos por clave:

```jsx
  const servicios = lineas.filter(l => l.tipo === 'servicio')
  const lineaDe = (p) => (p.tipo === 'servicio' ? servicios[cot.partidas.filter(x => x.tipo === 'servicio').indexOf(p)] : porClave.get(p.clave))
```

6. Envío a `calcular` y `guardar`: `partidas: cot.partidas.map(p => (p.tipo === 'servicio' ? { tipo: 'servicio', descripcion: p.descripcion, cantidad: p.cantidad, precio: p.precio } : { tipo: p.tipo, clave: p.clave, cantidad: p.cantidad }))`, más `vehiculo: cot.sinVehiculo ? null : cot.vehiculo, km: cot.km, observaciones: cot.observaciones`; quitar `registra` y `sucursal` del cuerpo (los pone el servidor). La `firma` del `useMemo` incluye `p.tipo, p.descripcion, p.precio`.

7. Autorizar: si `yo.usuario.rol` es `gerente` o `admin` y la cotización guardada tiene `auditoria.especiales && !auditoria.autorizada`, el banner amarillo agrega `<button className="btn" onClick={autorizar}><ShieldCheck />Autorizar condiciones</button>` que llama `api.autorizarCotizacion(cot.id)` y luego `cambiar({ auditoria: r.cotizacion.auditoria })`.

8. CSS:

```css
.cz-modos { display: flex; gap: 4px; margin-bottom: 8px }
.cz-modos button { border: 1px solid var(--line); background: #fff; border-radius: 999px; padding: 4px 12px; font-weight: 600; font-size: 13px; cursor: pointer }
.cz-modos button.on { background: var(--blue); border-color: var(--blue); color: #fff }
.cz-servicio { display: grid; grid-template-columns: minmax(0,1fr) 70px 120px auto; gap: 8px; align-items: center }
.cz-servicio input { border: 1px solid var(--line); border-radius: var(--r-sm); padding: 9px 10px }
.cz-servicio .d-meta { grid-column: 1 / -1 }
@media (max-width: 640px) { .cz-servicio { grid-template-columns: 1fr 70px; } .cz-servicio input:first-child { grid-column: 1 / -1 } }
```

- [ ] **Step 4: `MisCotizaciones.jsx`**

Quitar `registra` y "Solo las mías (login)"; usar `const { yo } = useSesion()`; el interruptor "Solo las mías" solo aparece para gerente/admin y envía `mias: 1`; agregar columna "Placas" (`c.placas`) en la tabla; la búsqueda dice "Cliente, RFC, placas o folio".

- [ ] **Step 5: Compilar y probar de punta a punta**

Run: `cd frontend && npx vite build`; reiniciar servidor.
Probar con un usuario de Celaya con clave de piso 28: buscar "SAGARPA" (ERP), elegir 28290, elegir vehículo GMT6637, km 84488, observaciones; agregar MAU-828 ×4, accesorio ALL-144 ×4 (pestaña Accesorios), servicio "Balanceo" ×4 a $60 y "Alineación" ×1 a $400; guardar; abrir PDF (vehículo, bloques, firma con perfil, leyendas); pedir condiciones especiales con motivo, entrar como gerente de Celaya y autorizar; confirmar que un asesor de Querétaro no ve esa cotización.

- [ ] **Step 6: Revisión** — `npm test` pasa.

---

### Task 13: Cierre — documentación, memoria y limpieza

**Files:**
- Modify: `README.md` (pendientes), `docs/superpowers/specs/2026-10-15-cotizador-fase2-design.md` (estado), `.env.example`
- Delete: código provisional ya sin uso (`listarAsesores`, `asesorPorLogin`, `buscarClientes`, `detalleCliente` de `server/clientes.js` si nada los importa; verificar con `grep -rn "clientes')" server`).

- [ ] **Step 1:** `grep -rn "asesorPorLogin\|listarAsesores\|buscarClientes\|detalleCliente\|leerRegistra\|guardarRegistra" server frontend/src` → solo deben quedar definiciones; eliminar las que no tengan usos y sus pruebas.
- [ ] **Step 2:** README: quitar "Login de asesores" de pendientes; agregar "Primer administrador: `npm run migrar` y el comando de Task 7 Step 6"; dejar pendientes: catálogo de servicios, Vender, Michelin en vivo, correo SMTP.
- [ ] **Step 3:** `npm test` (todas pasan) y `cd frontend && npx vite build` sin errores.
- [ ] **Step 4:** Avisar al usuario que todo está listo para revisión; **no** hacer commit hasta que lo indique.

---

## Self-review (hecho)

- Cobertura spec login: acceso público/protegido (T6, T8), roles (T5, T6, T10), tablas (T1), contraseñas y bloqueo (T3, T5), sesión única e inactividad (T4), CSRF (T6), importación (T7), UI (T8, T9), venta caída firmada (T6, T8). Fuera de alcance respetado (sin correo, sin 2FA, sin API de la app).
- Cobertura spec cotizador: asesores del ERP vía sesión/clave piso (T7, T10, T12), cliente Tp C (T2, T10, T12), vehículos Tp V sin repetidos (T2, T12), km/observaciones (T10, T12), accesorios clase L (T10, T12), servicios libres (T10, T12), PDF (T11), candado ERP (T2), "Solo mi cartera" eliminado (T12). El perfil del asesor que el spec del cotizador posponía al login se implementa en T9 y alimenta el PDF en T11.
- Nombres consistentes: `requiereSesion`, `req.sesion.{usuario,sucursalId,token}`, `UsuarioPublico.sucursales[{sucursalId, clavePiso}]`, `erp.buscarClientesERP/vehiculosCliente/asesoresPiso`, `cot.guardar(body, sesion)`, `cot.limpiarPartida/partidaValida`.

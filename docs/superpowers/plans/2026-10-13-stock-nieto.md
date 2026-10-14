# Stock Nieto Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Herramienta interna de consulta de existencias y precios (vistas Mostrador e Inventario) con datos reales, que reemplaza la carátula de "Existencias Generales" de GeneXus.

**Architecture:** Backend Node/Express propio (puerto 4100) con un pool MySQL de **solo lectura** (con candado que rechaza cualquier sentencia que no sea SELECT/SHOW) y un pool local aparte para probar ventas caídas. Lógica de negocio portada de GeneXus (`ExistenciasGenerales`, `CalcularPrecios`, `NuevaVC`) reutilizando el motor de precios ya validado de Nieto 360°. Frontend React + Vite + Tailwind que sigue la maqueta aprobada (`mockup/index.html`).

**Tech Stack:** Node 20, Express 5, mysql2, exceljs, `node:test`; React 19, Vite 7, Tailwind 4, lucide-react, fuente Saira.

**Spec:** `docs/superpowers/specs/2026-10-13-stock-nieto-design.md`

## Global Constraints

- REGLA DE ORO: producción solo lectura. Ningún INSERT/UPDATE/DELETE/DDL contra producción. Escrituras de prueba solo en `stock_nieto_local`.
- Nieto 360° (`C:\Users\SISTEMAS\Claude\Existencias`) solo lectura: se copia código, nunca se edita.
- Trabajo local; no desplegar.
- Colores: rojo `#E32323`, azul `#005C96`; tipografía Saira / Saira Condensed; logo `logo_nieto.png`.
- Textos en español, sentence case, sin mayúsculas sostenidas en etiquetas.
- Sin login (middleware `sesion` pasa siempre; queda el punto de enganche).
- Precios: idénticos al panel viejo al centavo.

## Datos verificados del esquema (espejo local, 2026-10-13)

- `sucursal`: 23 filas. Columnas del panel viejo = SucursalId 2–8, 10–18, 20, 21, 23 (se omiten 1 BGA, 9 LPM, 19 BJYA, 22 CMTY).
- "Sin actualización reciente" (evento Refresh de GeneXus): `SucursalUltActualizacion` más antigua que 90 min (`TDiff(now-1h, ult) > 1800 s`), excluyendo 9 y 19.
- Existencia por sucursal en el panel viejo = `sucursalarticulo.almstock` (físico). "En proceso" = `almreservadoov + AlmReservadoPatio + AlmReservadoVirtual + AlmReservadoEviNoInv`. "Pendiente recibir" = `almpenrec`.
- Semáforo `almcat.almdisponible`: `N` verde (normal), `A` amarillo (en asignación), `S` rojo (sin abasto).
- Sustituto: `almcat.almcvesus`. Ficha: `ModeloId` → `modelo.ModeloDoc` → `http://multillantasnieto.net:8081/Existencias/Fichas/{ModeloDoc}`.
- Inventario Michelin = columnas "BGA-M5 / BGA-M21" del viejo = `mllnt.productosinvmich.pinvm05 / pinvm21` (no existe en el espejo local → se muestra "no disponible").
- Reglas de carga (`grdExistencias.Load`):
  - Con existencia: se carga si `suma(almstock) > 0` o `en proceso > 0`. Status F/G/R → `CalcularPrecios`; otros → precio de lista.
  - Sin filtro: status F/G/T/R → `CalcularPrecios`; otros ≠ I → lista; `I` no se carga.
  - IVA = 0 si `almiva='N'`, si no 16 %.
- Faltan en el espejo: `ventascaidas`, `catalogoclase`, catálogo de categorías de cliente → se cubren como se indica en las tareas.

## Estructura de archivos

```
Stock_Nieto/
  package.json                 # backend
  .env.example                 # variables (sin valores reales)
  server/
    index.js                   # arranque Express, rutas, estáticos
    config.js                  # lee .env estilo espejo (valor tal cual)
    db.js                      # pools lectura/escritura + candado solo-lectura
    precios.js                 # motor CalcularPrecios (copiado de Nieto 360°)
    busqueda.js                # interpreta el texto de búsqueda
    catalogos.js               # sucursales, categorías, crédito, marcas, clases
    articulos.js               # consulta principal + detalle
    exportar.js                # Excel
    ventasCaidas.js            # validación + inserción (pool escritura)
    cache.js                   # copiado de Nieto 360°
  server/test/*.test.js
  sql/stock_nieto_local.sql    # BD local de pruebas (solo ventascaidas)
  frontend/                    # Vite React
    src/main.jsx, App.jsx, index.css
    src/api.js
    src/estado.js              # contexto: sucursal, cliente, crédito, filtros, vista
    src/components/{Encabezado,Franja,Filtros,Mostrador,Detalle,MostrarCliente,Inventario,VentaCaida,Exportar}.jsx
    public/img/logo_nieto.png
```

---

### Task 1: Backend base con candado de solo lectura

**Files:**
- Create: `package.json`, `.env.example`, `server/config.js`, `server/db.js`, `server/index.js`, `server/cache.js` (copia de `Existencias/cache.js`)
- Test: `server/test/db.test.js`

**Interfaces:**
- Produces: `config` (objeto con `DB_READ_*`, `DB_WRITE_*`, `PORT`, `MICH_SCHEMA`, `TIRES_DIR`); `leer(sql, params) → Promise<rows>`; `escribirLocal(sql, params) → Promise<result>`; `esSoloLectura(sql) → boolean`; `verificarPermisos() → Promise<void>` (lanza si el usuario de lectura en host no-local tiene INSERT/UPDATE/DELETE/DROP/ALTER/CREATE/TRUNCATE/REPLACE/ALL PRIVILEGES/SUPER/GRANT OPTION).

- [ ] **Step 1:** `npm init -y`; dependencias `express@5 mysql2 exceljs`; script `"test": "node --test server/test"`, `"dev": "node --watch server/index.js"`.
- [ ] **Step 2: Test que falla**

```js
// server/test/db.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { esSoloLectura } = require('../db');
test('solo deja pasar SELECT/SHOW/WITH', () => {
  assert.ok(esSoloLectura('SELECT 1'));
  assert.ok(esSoloLectura('  show grants'));
  assert.ok(esSoloLectura('WITH x AS (SELECT 1) SELECT * FROM x'));
  for (const s of ['INSERT INTO a VALUES(1)', 'update a set b=1', 'DELETE FROM a', 'DROP TABLE a',
                   'SELECT 1; DELETE FROM a', 'CALL p()', 'SELECT * FROM a INTO OUTFILE "x"', 'LOCK TABLES a READ'])
    assert.ok(!esSoloLectura(s), s);
});
```
- [ ] **Step 3:** `npm test` → falla (módulo no existe).
- [ ] **Step 4: Implementar** `server/config.js` (parser igual al de `espejo.js`: `clave=valor` tal cual, ignora `#`), `server/db.js`:

```js
const mysql = require('mysql2/promise');
const config = require('./config');
const SOLO = /^\s*(select|show|with)\b/i;
const PROHIBIDO = /\b(insert|update|delete|replace|drop|alter|create|truncate|grant|revoke|call|lock|unlock|set|into\s+(out|dump)file)\b/i;
function esSoloLectura(sql) {
  const s = String(sql);
  if (s.includes(';')) return false;
  return SOLO.test(s) && !PROHIBIDO.test(s.replace(/'[^']*'/g, "''"));
}
const lectura = mysql.createPool({ host: config.DB_READ_HOST, port: +config.DB_READ_PORT || 3306,
  user: config.DB_READ_USER, password: config.DB_READ_PASS, database: config.DB_READ_DB,
  connectionLimit: 10, dateStrings: true, multipleStatements: false });
const escritura = config.DB_WRITE_DB ? mysql.createPool({ host: config.DB_WRITE_HOST, port: +config.DB_WRITE_PORT || 3306,
  user: config.DB_WRITE_USER, password: config.DB_WRITE_PASS, database: config.DB_WRITE_DB, connectionLimit: 2 }) : null;
async function leer(sql, params = []) {
  if (!esSoloLectura(sql)) throw new Error('Bloqueado: solo se permiten consultas de lectura');
  const [rows] = await lectura.query(sql, params); return rows;
}
async function escribirLocal(sql, params = []) {
  if (!escritura) throw new Error('Sin base local de escritura configurada');
  if (!/^(127\.0\.0\.1|localhost)$/.test(config.DB_WRITE_HOST)) throw new Error('La escritura solo se permite en base local');
  const [r] = await escritura.query(sql, params); return r;
}
const LOCAL = /^(127\.0\.0\.1|localhost|::1)$/;
async function verificarPermisos() {
  if (LOCAL.test(config.DB_READ_HOST)) return;           // espejo local
  const filas = await leer('SHOW GRANTS');
  const p = filas.map(f => Object.values(f)[0]).join(' ; ');
  const malos = ['INSERT','UPDATE','DELETE','DROP','ALTER','CREATE','TRUNCATE','REPLACE','ALL PRIVILEGES','SUPER','GRANT OPTION']
    .filter(x => new RegExp(`\\b${x.replace(' ', '\\s+')}\\b`, 'i').test(p));
  if (malos.length) throw new Error(`Usuario de lectura con permisos de escritura (${malos.join(', ')}). No arranco.`);
}
module.exports = { esSoloLectura, leer, escribirLocal, verificarPermisos };
```
`server/index.js`: Express, `GET /api/salud` → `{ ok, base, sincronizado }`; llama `verificarPermisos()` antes de `listen`; si falla, `process.exit(1)`.
- [ ] **Step 5:** `npm test` → pasa. `.env` local apuntando al espejo `existencias_espejo` (credenciales de `MIRROR_LOCAL_*`); `npm run dev`; `curl localhost:4100/api/salud` → `ok:true`.
- [ ] **Step 6:** commit `feat: backend base con candado de solo lectura`.

### Task 2: Motor de precios

**Files:** Create `server/precios.js`; Test `server/test/precios.test.js`

**Interfaces:**
- Produces: `descPorCredito(cd, dcred) → number`; `cargarPromosActivas(leer) → Promise<Promo[]>`; `calcularPreciosJS(prod, categ, categ, dcred, promos) → {base, descuento, promocion, nc, pventa, iva, pneto, promtipo, promnreg}` (copia literal de Nieto 360° `server.js:744-882`, con `pool.query` → `leer`); `precioPanel(fila, {categ, dcred, conExistencia, promos, catMap}) → {lista, descuento, promocion, nc, pventa, iva, pneto, forzadoALista}` (reglas de status del `Load`).

- [ ] **Step 1: Tests que fallan** (valores del panel viejo, categoría Piso, contado):

```js
const { test } = require('node:test'); const assert = require('node:assert');
const { calcularPreciosJS, precioPanel } = require('../precios');
const promo8 = [{ promnreg: 1, promtipo: '', promstatus: 'T', promnc: 0, prominf: 0,
  a2: [{ categcve: 1, promda: 8 }], a7: [], a1: [], a3: [] }];
test('BAU-857 piso contado = 5,042.32', () => {
  const r = calcularPreciosJS({ almcve: 'BAU-857', grucve: '08', almstat: 'G', almrin: 19, almiva: 'S',
    almplist: 5249.79, almusd: 0, descCat: 10 }, 1, 1, 0, promo8);
  assert.deepStrictEqual([r.pventa, r.iva, r.pneto], [4346.83, 695.49, 5042.32]);
});
test('BLT-758 piso contado = 3,549.46', () => {
  const r = calcularPreciosJS({ almcve: 'BLT-758', grucve: '21', almstat: 'G', almrin: 17, almiva: 'S',
    almplist: 4079.84, almusd: 0, descCat: 25 }, 1, 1, 0, []);
  assert.deepStrictEqual([r.pventa, r.iva, r.pneto], [3059.88, 489.58, 3549.46]);
});
test('status O sin filtro de existencia = precio de lista', () => {
  const r = precioPanel({ almcve: 'X', grucve: '21', Status: 'O', almrin: 17, IVA_Flag: 'S', PLista: 100 },
    { categ: 1, dcred: 0, conExistencia: false, promos: [], catMap: { '21': { cgdesc: 25 } } });
  assert.strictEqual(r.pneto, 116); assert.strictEqual(r.forzadoALista, true);
});
test('almiva N no cobra IVA', () => {
  const r = calcularPreciosJS({ almcve: 'X', grucve: '1', almstat: 'G', almrin: 0, almiva: 'N', almplist: 100, descCat: 0 }, 1, 1, 0, []);
  assert.strictEqual(r.iva, 0);
});
```
- [ ] **Step 2:** `npm test` → falla.
- [ ] **Step 3:** Copiar funciones; escribir `precioPanel` siguiendo `Load`: F/G/R (con existencia) o F/G/T/R (sin) → motor; si no → `pventa = PLista`, desc/promo 0, IVA según `almiva`.
- [ ] **Step 4:** `npm test` → pasa.
- [ ] **Step 5:** commit `feat: motor de precios portado de CalcularPrecios`.

### Task 3: Intérprete de búsqueda

**Files:** Create `server/busqueda.js`; Test `server/test/busqueda.test.js`

**Interfaces:** Produces `interpretar(q) → { ancho?: string, serie?: string, rin?: string, texto?: string }`.

- [ ] **Step 1: Tests que fallan**

```js
const { test } = require('node:test'); const assert = require('node:assert');
const { interpretar } = require('../busqueda');
const casos = [
  ['265 70 17', { ancho: '265', serie: '70', rin: '17' }],
  ['265/70R17', { ancho: '265', serie: '70', rin: '17' }],
  ['245/45ZR19', { ancho: '245', serie: '45', rin: '19' }],
  ['265/70/17', { ancho: '265', serie: '70', rin: '17' }],
  ['245 75', { ancho: '245', serie: '75' }],
  ['R17', { rin: '17' }], ['rin 22.5', { rin: '22.5' }],
  ['33X12.50R15', { texto: '33X12.50R15' }], ['16.9-28', { texto: '16.9-28' }],
  ['KO3', { texto: 'KO3' }], ['BLT-758', { texto: 'BLT-758' }], ['%pilot%sport%', { texto: 'pilot%sport' }],
  ['', {}],
];
for (const [q, esp] of casos) test(q || '(vacío)', () => assert.deepStrictEqual(interpretar(q), esp));
```
- [ ] **Step 2:** falla. **Step 3:** implementar con las regex de la maqueta + `rin \d+(\.\d)?` + recorte de `%` de los extremos. **Step 4:** pasa. **Step 5:** commit `feat: intérprete de búsqueda por medida o texto`.

### Task 4: Catálogos

**Files:** Create `server/catalogos.js`; Modify `server/index.js` (ruta `GET /api/catalogos`); Test `server/test/catalogos.test.js`

**Interfaces:**
- Produces: `SUCURSALES_PANEL = [2,3,4,5,6,7,8,10,11,12,13,14,15,16,17,18,20,21,23]`; `desactualizada(ultAct: string, ahora: Date) → boolean` (> 90 min; ids 9 y 19 nunca); `obtenerCatalogos() → { sucursales:[{id,clave,nombre,ultAct,desactualizada}], categorias:[{id,nombre}], creditos:[0,15,30,45,60], marcas:[{id,nombre,codigos,clases}], clases:[{id,nombre,icono,gruclas[]}], ultimaActualizacion }`.
- Categorías: lista fija tomada del combo del viejo (ids 1–4, 6–25 del análisis §3.1).
- Marcas: lista fija del viejo — auto: Michelin `MI`, BFGoodrich `BF`, Uniroyal `UN`, BFGoodrich/Uniroyal MTO, Otras marcas, Rovelo `RO`, Continental `CT`, Fronway, Toyo, Lanvigator, Bridgestone, Firestone; camión: Michelin, BFGoodrich, Uniroyal, Otras. Los códigos `grumar` faltantes se obtienen con `SELECT DISTINCT TRIM(g.grumar), c.CatalogoMarcaDescripcion FROM almgru g LEFT JOIN catalogomarca c ON c.CatalogoMarcaNombre=g.grumar` (step 1).
- Clases: `SELECT gruclas, COUNT(*), MIN(grunom) FROM almgru GROUP BY gruclas` (step 1) para mapear Auto/Camión/Agrícola/Industrial/Muevetierra/Moto/Cámaras a códigos.

- [ ] **Step 1:** Ejecutar las dos consultas de exploración contra el espejo y anotar el mapeo en `catalogos.js` (comentario con fecha).
- [ ] **Step 2: Test que falla**

```js
const { desactualizada } = require('../catalogos');
test('90 min marca desactualizada', () => {
  const ahora = new Date('2026-10-13T15:00:00');
  assert.strictEqual(desactualizada('2026-10-13 13:29:00', ahora, 2), true);
  assert.strictEqual(desactualizada('2026-10-13 13:31:00', ahora, 2), false);
  assert.strictEqual(desactualizada('2023-07-07 18:11:01', ahora, 9), false);
});
```
- [ ] **Step 3:** falla → implementar → pasa.
- [ ] **Step 4:** `curl localhost:4100/api/catalogos` devuelve 19 sucursales con nombres.
- [ ] **Step 5:** commit `feat: catálogos de sucursales, clientes, marcas y clases`.

### Task 5: Búsqueda de artículos

**Files:** Create `server/articulos.js`; Modify `server/index.js` (`GET /api/articulos`); Test `server/test/articulos.test.js`

**Interfaces:**
- Consumes: `leer`, `interpretar`, `precioPanel`, `cargarPromosActivas`, `descPorCredito`, `SUCURSALES_PANEL`, `cache.recordar`.
- Produces: `buscarArticulos(params) → { articulos: Articulo[], total, sincronizado }` donde

```
Articulo = { clave, descripcion, medida:{ancho,serie,rin}, marca:{codigo,nombre}, clase, grupo, mspn, status,
  disponibilidad:'N'|'A'|'S'|null, imagen, ficha:boolean, sustituto:string|null,
  existencias:{ [clave_sucursal]: number },   // almstock
  enProceso:number, porRecibir:number, totalRed:number,
  michelin:{m05,m21}|null, precio:{lista,descuento,promocion,nc,pventa,iva,pneto,usd:boolean},
  campana:{nombre,pdf}|null, remate:number|null }
```
- Parámetros: `q, clase, marca (csv), conExistencia (default true), renovado, categ (default 1), cred (default 0), orden (disp|pa|pd), limit (default 50, máx 200), offset`.

- [ ] **Step 1: Test que falla (integración, se salta si no hay BD)**

```js
const { buscarArticulos } = require('../articulos');
test('BLT-758 aparece con precio y existencias', async (t) => {
  let r; try { r = await buscarArticulos({ q: 'BLT-758', conExistencia: false }); } catch (e) { t.skip('sin BD'); return; }
  const a = r.articulos.find(x => x.clave === 'BLT-758');
  assert.ok(a); assert.ok(a.precio.pneto > 0); assert.ok('QRO' in a.existencias);
});
test('medida 245 75 17 filtra por ancho/serie/rin', async (t) => {
  let r; try { r = await buscarArticulos({ q: '245 75 17', conExistencia: false }); } catch { t.skip('sin BD'); return; }
  assert.ok(r.articulos.every(a => +a.medida.ancho === 245 && +a.medida.serie === 75 && +a.medida.rin === 17));
});
```
- [ ] **Step 2:** falla.
- [ ] **Step 3: Implementar** SQL (pivot por sucursal con `MAX(CASE WHEN s.SucursalId=? THEN s.almstock END)`, suma de reservas, `almpenrec`, join `almgru`, `modelo`, `campana` como en Nieto 360° `server.js:360-396`; `HAVING` según reglas de existencia; `status <> 'I'` sin filtro; marca/clase por códigos de Task 4; texto: `ALMNOM LIKE ? OR almcve LIKE ? OR almnpart LIKE ?` con `%texto%`; renovado: si `renovado` falso excluir clase/grupo de renovado (definir con la consulta de Task 4); orden y `LIMIT/OFFSET`). Michelin desde `${MICH_SCHEMA}.productosinvmich` con `try/catch` (null si no existe). Precio con `precioPanel` por fila. Remate: `artprom` vigente por clave (`promprec`) si existe la columna; si no, `null` (registrar en el commit).
- [ ] **Step 4:** pasa. Verificación manual: 3 artículos comparados contra el panel viejo (precio piso/contado y existencias por sucursal) — anotar en el commit.
- [ ] **Step 5:** commit `feat: búsqueda de artículos con existencias y precio`.

### Task 6: Detalle, desglose de reservas, PDFs e imágenes

**Files:** Modify `server/articulos.js` (`detalleArticulo`), `server/index.js` (rutas `GET /api/articulos/:cve`, `GET /api/ficha/:cve`, `GET /api/campana-pdf?url=`, `GET /img/llantas/:archivo`); Test en `server/test/articulos.test.js`

**Interfaces:**
- Produces: `detalleArticulo(cve, {categ, cred}) → Articulo & { reservas:[{sucursal, nombre, stock, ov, os, virtual, evidencias, recepcion}], sustitutoInfo: Articulo|null, imagenes:string[] }`.
- Mapeo de reservas (validar en step 1): `ov=almreservadoov`, `os=AlmReservadoPatio`, `virtual=AlmReservadoVirtual`, `evidencias=AlmReservadoEviNoInv`, `recepcion=almpenrec`, `disponible=almstock − (ov+os+virtual+evidencias)`.
- Imágenes: busca en `TIRES_DIR` (default `C:/Users/SISTEMAS/Claude/Existencias/frontend/public/assets/tires`, solo lectura) `{clave|mspn}{,_02.._05}.{png,jpg,webp}`.
- Proxy PDF: solo hosts `multillantasnieto.net:8081` (lista blanca), `GET`, `Content-Type: application/pdf`.

- [ ] **Step 1:** Elegir un artículo con reservas ≠ 0 en el espejo; abrir `com.existencias.reservadoov?{clave}` (GET, lectura) y confirmar el mapeo de columnas. Ajustar el mapeo si no coincide.
- [ ] **Step 2: Test que falla:** `detalleArticulo('BLT-758')` trae `reservas` con 19 sucursales y `imagenes.length >= 1`.
- [ ] **Step 3:** implementar. **Step 4:** pasa; `curl -I /api/ficha/BLT-758` → `200 application/pdf`.
- [ ] **Step 5:** commit `feat: detalle de artículo, reservas, ficha e imágenes`.

### Task 7: Exportar a Excel

**Files:** Create `server/exportar.js`; Modify `server/index.js` (`GET /api/export.xlsx`); Test `server/test/exportar.test.js`

**Interfaces:** Produces `generarExcel(articulos, sucursales) → Promise<Buffer>`. Columnas (orden de `ExportarTodoExcel`, `Existencias.txt:4664`): Grupo, Clave, Descripción, Status, N. Parte, P. Lista, Desc., % NC, Promo., P. Venta, IVA, P. Neto, En proceso, una columna por sucursal, M5, M21, Cod. Tra.

- [ ] **Step 1:** leer `Existencias.txt:4664-4800` y fijar encabezados exactos.
- [ ] **Step 2: Test que falla:** `generarExcel([art], suc)` → buffer que `exceljs` relee con fila 1 = encabezados esperados y fila 2 = clave del artículo.
- [ ] **Step 3:** implementar (`alcance=busqueda` usa los filtros sin `limit`; `alcance=todo` sin filtros, `conExistencia=false`). **Step 4:** pasa.
- [ ] **Step 5:** commit `feat: exportar existencias a Excel`.

### Task 8: Ventas caídas (base local)

**Files:** Create `sql/stock_nieto_local.sql`, `server/ventasCaidas.js`; Modify `server/index.js` (`POST /api/ventas-caidas`); Test `server/test/ventasCaidas.test.js`

**Interfaces:**
- Produces: `validarVC(body) → {ok:true, datos}|{ok:false, errores:{campo:mensaje}}`; `registrarVC(body) → {estado:201}|{estado:409, existencia}|{estado:400, errores}`.
- Cuerpo: `{ clave, descripcion, sucursal (valor del combo viejo), cantidad, cliente, concepto, efectuada:'S'|'N', origen?, comentario?, confirmar? }`.
- Mapeo sucursal del formulario → `SucursalId` (tabla `CASE` de `NuevaVC`, `Existencias.txt:17077-17111`); valores y textos de los combos (sucursal, concepto, origen) tomados del HTML de `com.existencias.nuevavc` (GET de lectura).

- [ ] **Step 1:** GET de `com.existencias.nuevavc?almcve=ALL-783&...` y extraer `value`/texto de los 3 combos; fijarlos en `ventasCaidas.js`.
- [ ] **Step 2:** `sql/stock_nieto_local.sql`:

```sql
CREATE DATABASE IF NOT EXISTS stock_nieto_local;
USE stock_nieto_local;
-- Estructura inferida de GeneXus (NuevaVC/ExportarVc). Verificar contra SHOW CREATE TABLE
-- de producción (solo lectura) antes de cualquier despliegue.
CREATE TABLE IF NOT EXISTS ventascaidas (
  VentasCaidasId INT AUTO_INCREMENT PRIMARY KEY,
  VentasCaidasFecha DATETIME NOT NULL,
  almcve CHAR(7) NOT NULL,
  SucursalId SMALLINT NOT NULL,
  VentasCaidasCliente VARCHAR(100) NOT NULL,
  VentasCaidasCantidad INT NOT NULL,
  VentasCaidasConcepto SMALLINT NOT NULL,
  VentasCaidasEfectuada CHAR(1) NOT NULL,
  VentasCaidasReemplazoVenta VARCHAR(40) NOT NULL DEFAULT '',
  VentasCaidasComentario VARCHAR(500) NOT NULL DEFAULT '',
  UsuarioLogin CHAR(20) NOT NULL DEFAULT ''
);
```
- [ ] **Step 3: Tests que fallan:** validación (cantidad ≥ 1, cliente requerido, concepto en lista, origen requerido solo si `efectuada='S'`), y `registrarVC` devuelve 409 si la sucursal tiene `almstock > 0` y no viene `confirmar`, 201 con `confirmar:true` (integración con BD local; skip si no hay).
- [ ] **Step 4:** implementar con `escribirLocal` (nunca `leer`/pool de producción). **Step 5:** pasa.
- [ ] **Step 6:** commit `feat: registro de ventas caídas en base local`.

### Task 9: Frontend base (encabezado, franja, filtros, estado)

**Files:** Create `frontend/` (Vite React), `frontend/src/{main.jsx,App.jsx,index.css,api.js,estado.js}`, `components/{Encabezado,Franja,Filtros,Exportar}.jsx`; copiar `mockup/img/logo_nieto.png` a `frontend/public/img/`.

**Interfaces:**
- `api.js`: `catalogos()`, `buscar(params, signal)`, `detalle(cve, params)`, `registrarVC(body)`, `urlExport(params)`. Base `/api` (Vite proxy a `localhost:4100`).
- `estado.js` (`useReducer` + contexto): `{ sucursal, categ, cred, q, clase, marcas:Set, conExistencia, renovado, vista:'mostrador'|'inventario', orden }`; `sucursal` persiste en `localStorage` con `try/catch`.
- Al cambiar vista: se conservan búsqueda y filtros y se vuelve a consultar (spec §4).

- [ ] **Step 1:** `npm create vite@7 frontend -- --template react`; instalar `tailwindcss @tailwindcss/vite lucide-react`; `vite.config.js` con proxy `/api` y `/img` → `http://localhost:4100`.
- [ ] **Step 2:** `index.css` con `@theme` (tokens de la maqueta: `--color-rojo:#E32323`, `--color-azul:#005C96`, etc.) y fuentes Saira.
- [ ] **Step 3:** Componentes copiando estructura y estilos de `mockup/index.html` (encabezado con logo, "Stock Nieto", indicador Sincronizado HH:MM, selector de vista; franja azul con Sucursal/Cliente/Crédito y barra de búsqueda; barra de filtros con pestañas de clase, menú de marcas con etiquetas, interruptores, Exportar).
- [ ] **Step 4:** Verificar en navegador (`npm run dev`) que los catálogos reales llenan los selectores; captura.
- [ ] **Step 5:** commit `feat(front): encabezado, búsqueda y filtros con datos reales`.

### Task 10: Vista Mostrador

**Files:** Create `components/{Mostrador,Detalle,MostrarCliente}.jsx`

- Grupos: disponible en mi sucursal / otras / sin existencia (oculto con "Solo con existencia", enlace para mostrar). Selector de orden. "Cargar más" con `offset`.
- Detalle: carga `detalle(cve)`; secciones de la maqueta; Michelin = un solo bloque "Inventario Michelin M5 / M21" (corrige duplicado de la maqueta); semáforo de disponibilidad (`N/A/S`) junto al título; remate si existe.
- Mostrar al cliente: pantalla completa, Esc para cerrar, sin datos internos.
- Estados: cargando (esqueleto), error con "Reintentar", sin resultados con "Registrar venta caída de medida no existente".

- [ ] **Step 1:** implementar. **Step 2:** comparar 5 artículos contra el panel viejo (precio y existencias) con capturas. **Step 3:** commit `feat(front): vista mostrador con detalle y modo cliente`.

### Task 11: Vista Inventario

**Files:** Create `components/Inventario.jsx`

- Tarjetas resumen calculadas sobre los artículos cargados; sucursales desactualizadas desde catálogos.
- Renglón por artículo: cuadritos por sucursal (intensidad relativa al máximo de la página; mi sucursal con marco rojo; desactualizada rayada), segunda línea Michelin M5/M21, total en red.
- Expandir → `detalle(cve)` y tarjetas de reservas por sucursal con movimiento + acciones.

- [ ] **Step 1:** implementar. **Step 2:** verificar con captura y con 2 artículos contra el popup "En proceso" del viejo. **Step 3:** commit `feat(front): vista inventario con desglose de reservas`.

### Task 12: Venta caída y exportar en el front

**Files:** Create `components/VentaCaida.jsx`; Modify `components/Exportar.jsx`

- Modal con los combos de Task 8; flujo 409 → aviso "sí tiene N" → "Guardar de todos modos" (`confirmar:true`); éxito → aviso "Venta caída guardada".
- Exportar: abre `urlExport({alcance})` en descarga.

- [ ] **Step 1:** implementar. **Step 2:** registrar una venta caída de prueba y verificar la fila en `stock_nieto_local.ventascaidas`. **Step 3:** commit `feat(front): venta caída y exportación`.

### Task 13: Integración y verificación final (escritorio)

**Files:** Modify `server/index.js` (sirve `frontend/dist` en `/`), `.claude/launch.json` (configs `stock-api` y `stock-front`); Create `README.md`.

- [ ] **Step 1:** `npm run build --prefix frontend`; backend sirve `dist`; prueba completa en `http://localhost:4100`.
- [ ] **Step 2:** checklist del spec: todas las funciones del viejo presentes (búsqueda, filtros clase/marca/renovado/existencia, categoría y crédito, precios desglosados, existencias por sucursal, en proceso, pendiente recibir, sustituto, ficha, imagen, campaña NC/PDF, remate, Michelin, sucursales desactualizadas, export Todo/Filtrado, venta caída incl. medida no existente).
- [ ] **Step 3:** `npm test` en verde; capturas de ambas vistas.
- [ ] **Step 4:** commit `chore: integración local y README`.

Fase 2 (otro plan): responsivo tablet/celular; cambio de lectura a producción cuando el acceso de solo lectura esté estable.

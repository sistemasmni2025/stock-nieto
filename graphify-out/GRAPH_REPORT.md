# Graph Report - Stock_Nieto  (2026-12-02)

## Corpus Check
- 84 files · ~77,439 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .example 1, (none) 1)

## Summary
- 644 nodes · 1443 edges · 21 communities
- Extraction: 90% EXTRACTED · 10% INFERRED · 0% AMBIGUOUS · INFERRED: 141 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `63e97a2b`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- App.jsx
- escribirLocal
- server/articulos.js
- erp.js
- package.json
- Análisis técnico — "Existencias Generales" (Multillantas Nieto)
- ref_node_assert
- ventasCaidas.test.js
- Estructura de archivos
- Stock Nieto — diseño
- frontend/package.json
- cotizacionPdf.js
- config.js
- Login, roles y sesión única
- importar-asesores-erp.js
- Alcance
- index.js
- imagenes.js
- db.js
- Stock Nieto
- auth-http.test.js

## God Nodes (most connected - your core abstractions)
1. `escribirLocal()` - 42 edges
2. `App()` - 23 edges
3. `leer()` - 22 edges
4. `sucursales()` - 20 edges
5. `react` - 19 edges
6. `armarArticulos()` - 19 edges
7. `lucide-react` - 18 edges
8. `titulo()` - 17 edges
9. `recordar()` - 17 edges
10. `buscarArticulos()` - 16 edges

## Surprising Connections (you probably didn't know these)
- `Task 6: Detalle, desglose de reservas, PDFs e imágenes` --references--> `detalleArticulo()`  [INFERRED]
  docs/superpowers/plans/2026-10-13-stock-nieto.md → server/articulos.js
- `Task 7: Importación de usuarios desde la app de servicio` --references--> `sucursales()`  [INFERRED]
  docs/superpowers/plans/2026-10-19-login-y-cotizador-fase2.md → server/catalogos.js
- `Task 9: Frontend — Mi perfil y Usuarios (admin)` --references--> `sucursales()`  [INFERRED]
  docs/superpowers/plans/2026-10-19-login-y-cotizador-fase2.md → server/catalogos.js
- `Global Constraints` --references--> `escribirLocal()`  [INFERRED]
  docs/superpowers/plans/2026-10-19-login-y-cotizador-fase2.md → server/db.js
- `Task 4: Sesiones (sesión única + inactividad)` --references--> `escribirLocal()`  [INFERRED]
  docs/superpowers/plans/2026-10-19-login-y-cotizador-fase2.md → server/db.js

## Import Cycles
- None detected.

## Communities (21 total, 0 thin omitted)

### Community 0 - "App.jsx"
Cohesion: 0.06
Nodes (80): Task 12: Frontend del cotizador fase 2, Task 8: Frontend — sesión, inicio de sesión y candado de vistas, api, dinero(), medidaTxt(), mensaje409(), MODIFICA, nombreSinMedida() (+72 more)

### Community 1 - "escribirLocal"
Cohesion: 0.08
Nodes (56): express, bcrypt, crypto, generarTemporal(), hashear(), validarNueva(), verificar(), atributos() (+48 more)

### Community 2 - "server/articulos.js"
Cohesion: 0.08
Nodes (53): armarArticulos(), armarConsulta(), buscarArticulos(), campanasDe(), catMapDe(), datosExcel(), detalleArticulo(), { escape } (+45 more)

### Community 3 - "erp.js"
Cohesion: 0.08
Nodes (52): Task 10: Backend del cotizador con sesión, ERP, vehículo, accesorios y servicios, Task 2: ERP `aclientesos` solo lectura (A, C, V), autorizar(), calcular(), condicionesAutorizadas(), CREDITOS, descartar(), folio() (+44 more)

### Community 4 - "package.json"
Cohesion: 0.05
Nodes (40): author, dependencies, bcryptjs@^2.4.3, exceljs@^4.4.0, express@^5.3.0, mysql2@^3.24.6, nodemailer@^10.1.1, pdfkit@^0.20.2 (+32 more)

### Community 5 - "Análisis técnico — "Existencias Generales" (Multillantas Nieto)"
Cohesion: 0.05
Nodes (42): 10. Fórmula de precio (inferida del flujo de datos — **verificar contra BD**), 11. Lo que NO se puede obtener desde el frontend (gaps para resolver con BD/KB), 12. Insumos para la migración (referencia, sin implementar), 13. Artefactos recolectados (para re-análisis), 1.1 Cómo funciona (arquitectura runtime), 1. Identidad y stack, 2.1 ARTICULO / ALMACÉN (`alm*`) — entidad central, 2.2 GRUPO / MODELO (`gru*`, `Modelo*`) (+34 more)

### Community 6 - "ref_node_assert"
Cohesion: 0.08
Nodes (25): armarUsuarios(), norm(), PARTICULAS, partirNombre(), SEGUNDOS, titulo(), emparejarSucursal(), fs (+17 more)

### Community 7 - "ventasCaidas.test.js"
Cohesion: 0.08
Nodes (28): Task 8: Ventas caídas (base local), Global Constraints, Login con roles + Cotizador fase 2 — Plan de implementación, Mapa de archivos, Parte A — Login, roles y sesión única, Parte B — Cotizador fase 2, Self-review (hecho), Task 11: PDF con vehículo, servicios, firma del perfil y leyendas (+20 more)

### Community 8 - "Estructura de archivos"
Cohesion: 0.09
Nodes (22): Datos verificados del esquema (espejo local, 2026-10-13), Estructura de archivos, Global Constraints, Stock Nieto Implementation Plan, Task 10: Vista Mostrador, Task 11: Vista Inventario, Task 12: Venta caída y exportar en el front, Task 13: Integración y verificación final (escritorio) (+14 more)

### Community 9 - "Stock Nieto — diseño"
Cohesion: 0.08
Nodes (23): 1. Objetivo, 2. Reglas del proyecto, 3. Arquitectura, 4. Pantalla, 5. API, 6. Reglas de negocio (a portar desde GeneXus, no reinventar), 7. Errores, 8. Pruebas (+15 more)

### Community 10 - "frontend/package.json"
Cohesion: 0.11
Nodes (22): dependencies, lucide-react@^0.577.0, react@^19.2.0, react-dom@^19.2.0, devDependencies, tailwindcss@^4.2.1, @tailwindcss/vite@^4.2.1, vite@^7.3.1 (+14 more)

### Community 11 - "cotizacionPdf.js"
Cohesion: 0.15
Nodes (19): aFecha(), dinero(), fecha(), fs, generarPdf(), LOGO, miniatura(), partirDescripcion() (+11 more)

### Community 12 - "config.js"
Cohesion: 0.16
Nodes (8): ARCHIVO, fs, path, valor(), express, ORIGEN_PDF, path, v()

### Community 13 - "Login, roles y sesión única"
Cohesion: 0.15
Nodes (12): Acceso, API, Contexto, Contraseñas, Datos (base local `stock_nieto_local`), Fuera de alcance, Importación inicial, Interfaz (+4 more)

### Community 14 - "importar-asesores-erp.js"
Cohesion: 0.24
Nodes (9): cerrar(), fs, fs, AJUSTES, COLUMNAS, existeColumna(), existeTabla(), migrar() (+1 more)

### Community 15 - "Alcance"
Cohesion: 0.17
Nodes (11): 1. Quién cotiza (reemplazado por el login), 2. Cliente y vehículo, 3. Partidas, 4. PDF, 5. Seguridad con el ERP, 6. Datos (base local `stock_nieto_local`), Alcance, Contexto (+3 more)

### Community 16 - "index.js"
Cohesion: 0.18
Nodes (8): Task 1: Backend base con candado de solo lectura, verificarPermisos(), arrancar(), DIST, express, fs, path, rutas

### Community 17 - "imagenes.js"
Cohesion: 0.28
Nodes (8): CACHE, enCurso, fs, generar(), path, servirImagen(), sharp, TAMANOS

### Community 18 - "db.js"
Cohesion: 0.29
Nodes (6): esSoloLectura(), mysql, poolEscritura(), poolLectura(), assert, { test }

### Community 19 - "Stock Nieto"
Cohesion: 0.29
Nodes (6): Arranque local, Estructura, Pendiente antes de desplegar, Pruebas, Regla de oro, Stock Nieto

### Community 20 - "auth-http.test.js"
Cohesion: 0.29
Nodes (4): app, assert, H, { test, before, after }

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Parte A — Login, roles y sesión única` connect `ventasCaidas.test.js` to `App.jsx`, `erp.js`?**
  _High betweenness centrality (0.199) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `escribirLocal()` (e.g. with `Task 8: Ventas caídas (base local)` and `Global Constraints`) actually correct?**
  _`escribirLocal()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `App.jsx` be split into smaller, more focused modules?**
  _Cohesion score 0.06348020911127707 - nodes in this community are weakly interconnected._
- **Why does `Task 8: Frontend — sesión, inicio de sesión y candado de vistas` connect `App.jsx` to `ventasCaidas.test.js`?**
  _High betweenness centrality (0.194) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `sucursales()` (e.g. with `Task 10: Backend del cotizador con sesión, ERP, vehículo, accesorios y servicios` and `Task 7: Importación de usuarios desde la app de servicio`) actually correct?**
  _`sucursales()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `escribirLocal` be split into smaller, more focused modules?**
  _Cohesion score 0.07638279192273925 - nodes in this community are weakly interconnected._
- **Should `server/articulos.js` be split into smaller, more focused modules?**
  _Cohesion score 0.08076923076923077 - nodes in this community are weakly interconnected._
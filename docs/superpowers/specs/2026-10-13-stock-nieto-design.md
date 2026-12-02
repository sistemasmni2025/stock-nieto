# Stock Nieto — diseño

Fecha: 2026-10-13 · Estado: propuesto · Maqueta aprobada: `mockup/index.html`

## 1. Objetivo

Reemplazar la carátula de "Existencias Generales" (GeneXus, `http://multillantasnieto.net:8081/Existencias/servlet/com.existencias.existenciasgenerales`) por una herramienta nueva, simple y moderna para asesores y almacén: consultar llantas, ver existencia en vivo por sucursal, precio por tipo de cliente y registrar ventas caídas.

No es réplica del panel viejo: **todas** sus funciones se conservan, pero reorganizadas por lógica de venta.

### Usuarios
- **Asesor / mostrador**: cliente pregunta por una medida → ¿qué hay, dónde, cuánto, qué ofrezco si no hay?
- **Almacén**: ¿cuánto hay en cada sucursal, qué está en proceso o por recibir?

### Fuera de alcance (v1)
- Login (el original no tiene). El backend queda con un middleware de sesión "vacío" para agregarlo después.
- Carrito / compra / chat IA de Nieto 360°.
- Responsivo móvil: se hace **después** de cerrar la versión de escritorio (obligatorio antes de producción).

## 2. Reglas del proyecto

- **REGLA DE ORO: producción solo lectura.** Nada se crea, modifica ni elimina en la BD de producción ni en servidores productivos. Solo consultas `SELECT`. El backend verifica al arrancar que el usuario de lectura no tenga privilegios de escritura y se niega a iniciar si los tiene. Fase actual = pura consulta; cotizador y venta vendrán después (se decidirá entonces cómo escribir).

- **Nieto 360°** (`C:\Users\SISTEMAS\Claude\Existencias`) es solo lectura. Se copian archivos a este proyecto y se modifican las copias.
- **Trabajo local primero**; despliegue solo cuando todo esté probado.
- Fuente de verdad de la lógica: código GeneXus en `Existencias/Capturas_Genexus/Existencias.txt` (panel `ExistenciasGenerales` ≈ línea 9515, `NuevaVC` ≈ 17073, `CalcularPrecios` ≈ 2477, `ExportarTodoExcel` ≈ 4664) y el análisis `ANALISIS_EXISTENCIAS_GENERALES.md`.

## 3. Arquitectura

```
navegador ──HTTP──> Stock Nieto API (Node/Express, puerto 4100)
                      ├─ lee  MySQL `existencias` (almcat, almgru, sucursal, sucursalarticulo,
                      │        categdes, campana, artprom*, modelo, pinv…) + mllnt.productosinvmich
                      ├─ escribe MySQL `ventascaidas` (solo esta tabla)
                      ├─ proxy PDF fichas/campañas → multillantasnieto.net:8081
                      └─ sirve frontend compilado (frontend/dist)
```

- **Backend**: Express 5 + mysql2, copiado y recortado de Nieto 360° `server.js`:
  - `precios.js` ← `calcularPreciosJS`, `descPorCredito`, `cargarPromosActivas` (motor validado al centavo vs GeneXus).
  - `cache.js`, `actividad.js` (bitácora de consultas por IP, sin usuario) copiados tal cual.
  - Dos pools: `DB_READ_*` y `DB_WRITE_*` (la escritura solo toca `ventascaidas`).
- **Frontend**: React 19 + Vite + Tailwind v4 (mismo stack que Nieto 360° para que el equipo lo mantenga igual), `lucide-react`, tipografía Saira. Identidad del logo: rojo `#E32323`, azul `#005C96`.
- **Imágenes de llantas**: se copia la carpeta `assets/tires` de Nieto 360° (misma regla: `{clave|mspn}{_02..}.{png|jpg|webp}` → genérica por tipo → "no disponible").

### Entornos
| | Lectura | Escritura `ventascaidas` |
|---|---|---|
| Local | BD de producción con usuario **solo lectura** (datos en vivo) o espejo local `existencias_espejo` (copia diaria) — ver §9 | BD local `stock_nieto_local` con tabla `ventascaidas` clonada (misma DDL) |
| Producción | `existencias` | `existencias.ventascaidas` |

## 4. Pantalla

Encabezado fijo: logo Multillantas Nieto · "Stock Nieto" · indicador **Sincronizado HH:MM A.M./P.M.** (igual a Asociados Nieto: hora de la última consulta) · selector **Mostrador / Inventario**.

Franja azul: selectores **Sucursal** (se recuerda en el navegador), **Cliente** (categoría, 23 opciones), **Crédito** (Contado/15/30/45/60) · **barra de búsqueda única** + botón Buscar.

Barra de filtros: **Clase** (pestañas con ícono: Todas, Auto, Camión, Agrícola, Industrial, Muevetierra, Moto, Cámaras) · **Marca** (menú con casillas + etiquetas removibles; incluye las 12 de auto y 4 de camión del viejo) · interruptores **Solo con existencia** y **Renovado** · **Exportar** (Excel de esta búsqueda / de todo el catálogo).

### Búsqueda
Un solo campo que interpreta:
- Medida: `265 70 17`, `265/70R17`, `265/70ZR17`, `245 75` (ancho+serie), `R17` / `rin 17`, `16.9-28`, `33X12.50R15`.
- Texto: clave (`BLT-758`), MSPN/N. parte, modelo (`KO3`), como el `LIKE %…%` del viejo.

### Vista Mostrador
- Resultados agrupados: **Disponible en {mi sucursal}** → **En otras sucursales** → **Sin existencia** (oculto si "Solo con existencia", con enlace para mostrarlo). Orden: más existencia / precio ↑ / precio ↓.
- Fila: imagen, medida, marca+modelo, clave+MSPN, etiquetas (Promo, Campaña, status ≠ Gamma), "N aquí / N en X sucursales", precio neto (lista tachada si hay descuento).
- Panel de detalle (clic): imagen grande, **Mostrar al cliente**, Ficha técnica, Venta caída; aviso sin existencia + **sustituto** como alternativa; escalera de precio (lista → descuento → promo → venta → IVA → neto) + campaña NC con PDF + remate; **¿Dónde hay?** (disponible / en proceso / por recibir por sucursal, la mía primero, sucursales sin actualizar marcadas); bodegas M5/M21 e inventario Michelin ULT-21/ULT-05.
- **Mostrar al cliente**: pantalla completa con logo, foto, medida, modelo, precio neto con IVA y disponibilidad ("Disponible hoy en X" / "Bajo pedido"). Sin datos internos.

### Vista Inventario
- Tarjetas resumen: piezas en mi sucursal, en toda la red, en proceso, por recibir, sucursales sin actualizar.
- Un renglón por artículo: cuadritos por sucursal con intensidad de color según cantidad (mi sucursal con marco rojo, sin actualizar rayada); segunda línea: bodegas M5, M21, Michelin; total en red.
- Al expandir: **desglose de reservas** por sucursal (orden de venta, orden de surtido, virtual, evidencias, proceso de recepción) + acciones (ver en mostrador, sustituto, venta caída).

### Cambio de vista
**Se conservan búsqueda y filtros; los datos se vuelven a consultar** (resincroniza y actualiza la hora). Así el asesor ve el mismo artículo en las dos lentes sin reescribir.

### Venta caída
Formulario modal = `NuevaVC`: clave/descripción (prellenadas; o `NOEXIST` / "MEDIDA NO EXISTENTE EN GAMMA NIETO" si no hay resultados), sucursal (default: mi sucursal), cantidad, cliente, concepto (6 opciones), ¿se efectuó? Sí/No, origen (solo si Sí, 4 opciones), comentario. Si la sucursal **tiene existencia**, primer guardado avisa y el segundo confirma (igual al viejo). Inserta en `ventascaidas` con `UsuarioLogin` vacío.

## 5. API

| Método | Ruta | Respuesta |
|---|---|---|
| GET | `/api/catalogos` | sucursales (id, abreviación, nombre, últ. actualización, `desactualizada`), categorías, días de crédito, marcas, clases |
| GET | `/api/articulos?q&clase&marca[]&conExistencia&renovado&categ&cred&orden&limit&offset` | artículos con precio calculado, existencia por sucursal, en proceso, por recibir, M5/M21, Michelin, etiquetas, sustituto, `total` y `sincronizado` (hora del servidor) |
| GET | `/api/articulos/:cve` | detalle: desglose de reservas por sucursal (S/OV/OS/VIR/EVI/PEN), pendiente por recibir, sustituto con su precio/existencia, campaña (PDF, % NC), ficha |
| GET | `/api/ficha/:cve`, `/api/campana/:id/pdf` | proxy del PDF |
| GET | `/api/export.xlsx?alcance=busqueda|todo&…filtros` | Excel (columnas del `ExportarTodoExcel` de GeneXus) |
| POST | `/api/ventas-caidas` | `201` guardada · `409 {existencia}` si hay stock y no viene `confirmar:true` · `400` validación |

Paginación: 50 por página con "Cargar más" (el viejo usaba 20 × 661 páginas).

## 6. Reglas de negocio (a portar desde GeneXus, no reinventar)
- Precio: `CalcularPrecios` (ya portado en Nieto 360°): base lista/USD/premium, descuento por `categdes` según categoría y días de crédito, promos `artprom*` (aditiva o cascada), NC, IVA 16% salvo `almiva='N'`; descuentos solo para status F/G/T/R.
- Existencia disponible = stock − reservados (fórmula de Nieto 360° `server.js` 349-358).
- Filtros de clase/marca, renovado y con existencia: tal como `ExistenciasGenerales`.
- Mapeo de sucursal del formulario de venta caída → `SucursalId` (tabla `CASE` de `NuevaVC`).
- "Sucursal sin actualización reciente": umbral según GeneXus (a confirmar en el código; si no existe, 2 h).

## 7. Errores
- BD caída → aviso fijo "No se pudo consultar existencias; reintenta" + botón reintentar; se mantiene el último resultado marcado como no sincronizado.
- PDF/imagen no disponible → mensaje en el panel, nunca página rota.
- Venta caída: validación en cliente y servidor; si falla el guardado no se cierra el formulario.

## 8. Pruebas
- Unitarias: motor de precios contra valores reales del panel viejo (ej. BAU-857 piso/contado → neto $5,042.32; BLT-758 → $3,549.46), intérprete de búsqueda, validación de venta caída.
- API contra BD local: búsquedas representativas, desglose, export, inserción de venta caída en BD local.
- Comparativo lado a lado con el panel viejo para 10 artículos (existencias y precios iguales).
- Visual: revisión con capturas en escritorio; responsivo en fase 2.

## 9. Decisiones
- Lectura en local: **BD de producción con usuario solo lectura** (aprobado 2026-10-13). Ventas caídas en local se guardan en `stock_nieto_local.ventascaidas`. Escribir en `ventascaidas` de producción queda para cuando se despliegue y el usuario lo autorice explícitamente.

---

# Fase 2: Cotizador (2026-10-14)

## Objetivo
Centralizar en Stock Nieto lo que hoy está disperso: el asesor arma la cotización desde Mostrador, elige al cliente (sus condiciones se llenan solas desde el ERP), la guarda, la imprime/envía y la muestra al cliente. "Vender" queda como esqueleto hasta conocer el procedimiento real.

## Hallazgos que sostienen el diseño
- GeneXus: cotización y venta están desconectadas; la tabla `cotizacion` de producción casi no se usa (195 registros, 2013-2016).
- `cliente.ClienteId` = clave del ERP (`Clicve`). Validado contra `categoriacliente`.
- ERP `acategoriacliente` (SOAP, consulta): entrada `Clicve` → `Categncve`, `Clidcred`, `Agecve`, `Agenom`, `Agecorreo`. Hosts por sucursal en `ws-hosts.json` (red interna, alcanzable desde esta PC).
- Venta real (para después): crear venta → precio por cliente `awspv` → validar stock `awsexgpo` → `aoventa` (regresa orden). Documentado en `Existencias.txt` (GuardarVenta 7006) y Nieto 360° `compra.js`.

## Flujo
1. **Mostrador**: "Agregar a cotización" en el detalle y botón rápido por renglón. Contador "Cotización (n)" en el encabezado: selector de partidas (no carrito), persiste en el navegador.
2. **Cotizador**: buscador de cliente (nombre, RFC, clave; filtro "Solo mi cartera" por AsesorId) u opción "Cliente de mostrador" (Piso, contado). Al elegir: consulta ERP → categoría y crédito (editables, marcados "del ERP"). Partidas con cantidad editable, existencia en mi sucursal, precio unitario por categoría/crédito (motor validado), descuento, IVA, total. Acciones: Guardar (folio), PDF (modal + descarga), Mostrar al cliente, Enviar por correo, Vender (deshabilitado: "pendiente de definir proceso").
3. **Mis cotizaciones**: lista filtrable por quien registra; abrir y retomar.

## Reglas
- Precios se recalculan SIEMPRE en el servidor; nunca se confía en precios del navegador.
- Cotizaciones se guardan en la base LOCAL (`stock_nieto_local`), tablas propias `sn_cotizacion` / `sn_cotizacion_detalle`. Nada se escribe en producción.
- El ERP solo se usa con servicios de consulta en lista blanca (`acategoriacliente`; `awspv` cuando se integre). `aoventa` prohibido hasta autorización explícita.
- Correo en pruebas: todo envío se redirige a una dirección de prueba configurada (`MAIL_PRUEBA`); sin ella, el envío se rechaza.

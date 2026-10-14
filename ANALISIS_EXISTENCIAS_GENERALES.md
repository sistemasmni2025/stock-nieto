# Análisis técnico — "Existencias Generales" (Multillantas Nieto)
**Documento de ingeniería inversa para migración.** Reconstruido 100% desde el frontend público (sin acceso al KB de GeneXus ni a la base de datos). Fecha: 2026-10-13.

> **Propósito de este archivo:** servir de especificación completa para reprogramar/migrar la aplicación. Contiene TODO lo recuperable desde afuera: modelo de datos, variables, eventos, objetos, catálogos, reglas visuales y navegación. Al final se marca explícitamente lo que **NO** se puede obtener desde el cliente (lógica server-side) para que se resuelva con acceso a la BD.

---

## 1. Identidad y stack

| Dato | Valor |
|---|---|
| URL | `http://multillantasnieto.net:8081/Existencias/servlet/com.existencias.existenciasgenerales` |
| Generador | **GeneXus**, generador **Java** |
| Servidor app | **Apache Tomcat** (cookie `JSESSIONID`, ruta `/servlet/<clase>`, 404 con `Content-Language: es`) |
| Paquete | `com.existencias` |
| Theme GeneXus | `GeneXusXEv2` |
| Idioma | `spa` (es) · formato fecha `DMY` · hora 12h · decimal `.` · miles `,` |
| Build GeneXus | `gxBuild = 143440` |
| Contexto web | `/Existencias` |
| Front libs | jQuery, `gxgral.js` (runtime GeneXus, 658 KB), **ExtJS** vía `gxui/gxui-all.js`, Bootstrap `no-lib` |
| Assets campañas | PDFs en `http://multillantasnieto.net:8081/Existencias/Campanas/*.pdf` |
| Fichas técnicas | PDFs tipo `Ficha08-3-ADVANTAGECONTROL.pdf` |

### 1.1 Cómo funciona (arquitectura runtime)
- Es un **Web Panel GeneXus** server-rendered. El objeto principal `existenciasgenerales` **no usa masterpage**; los 6 popups sí (masterpage `RecentLinks` = componente `MPW0034`/`recentlinks`).
- Estado completo en input oculto **`GXState`** (JSON). El cliente envía deltas AJAX vía `executeServerEvent(nombre,...)` → POST al mismo servlet.
- **Seguridad GeneXus** (replicar o sustituir en migración): cada variable sensible lleva un JWT de integridad (`gxhash_<var>`, `GX_AUTH_EXISTENCIASGENERALES`), más `AJAX_SECURITY_TOKEN`, `GX_AJAX_KEY`/`GX_AJAX_IV`, y hashes por fila `hsh_245_NNNN`. El servidor valida que el cliente no alteró valores. **Implica:** no hay API REST limpia; todo pasa por el ciclo de postback cifrado de GeneXus.
- Grid paginado server-side: **661 páginas × 20 filas** (`PAGINADO_Caption = "Página 1 de 661"`), ~13,220 artículos. Datos de la página actual embebidos en `GrdexistenciasContainerData`.

---

## 2. Modelo de datos (entidades lógicas reconstruidas)

> Nombres físicos de atributos tomados del JS generado. Tipos/longitudes exactos donde el control los expone. Prefijo = entidad.

### 2.1 ARTICULO / ALMACÉN (`alm*`) — entidad central
| Atributo | Tipo | Len | Significado |
|---|---|---|---|
| `ALMCVE` | char | 7 | **Clave artículo (PK)** |
| `ALMNOM` | char | 70 | Descripción (búsqueda LIKE `%PILOT%SPORT%`) |
| `ALMANCHO` | decimal | 12 (2dec) | Ancho llanta |
| `ALMSERIE` | char | 6 | Serie (perfil) |
| `ALMRIN` | decimal | 14 (2dec) | Rin |
| `ALMNPART` | char | 10 | N. Parte / MSPN |
| `ALMSTAT` | char | 1 | Status: **G**amma, **F**uera de Gamma, **O**bsoleta, **I**nactiva, **R**estringida |
| `ALMPLIST` | decimal | 14 (2dec) | Precio lista (MXN) |
| `ALMPLUSD` | decimal | 14 (2dec) | Precio lista (USD) |
| `ALMUSD` | int | 1 | Flag: maneja dólares |
| `ALMIVA` | char | — | Incluye IVA (combo) |
| `ALMCODTRA` | char | 15 | Código de traza/dibujo (E-3, L-4, R-1W…) |
| `ALMPPREM` | decimal | — | Precio premium |
| `ALMIMAGEN` | svchar/url | 1000 | URL de imagen del producto |
| `ALMDISPONIBLE` | char | — | Indicador disponibilidad (semáforo) |
| `ALMCVESUS` | char | — | Clave de artículo sustituto |
| `ALMSTOCK` | int | — | Existencia (stock) |
| `ALMPENREC` | int | — | Pendiente de recibir |
| `ALMRESERVADOOV` | int | — | Reservado por orden de venta |
| `ALMRESERVADOPATIO` | int | — | Reservado en patio |
| `ALMRESERVADOVIRTUAL` | int | — | Reservado virtual |
| `ALMRESERVADOEVINOINV` | int | — | Reservado evidencia no-inventariado |

### 2.2 GRUPO / MODELO (`gru*`, `Modelo*`)
| Atributo | Tipo | Len | Significado |
|---|---|---|---|
| `GRUCVE` | char | 20 | Clave de grupo |
| `GRUNOM` | char | 35 | Nombre grupo |
| `GRUMAR` | char | 2 | Marca (código) |
| `GRUCLAS` | char | 1 | Clase (Auto, Camión, etc.) |
| `MODELOID` | int | 6 | Id modelo |
| `MODELODOC` | char | — | Nombre PDF ficha técnica |

### 2.3 SUCURSAL
| Atributo | Tipo | Significado |
|---|---|---|
| `SUCURSALID` | int | Id sucursal (ej. 20 = "BODEGA AUTOTANQUES VIRTUAL" / "SAN JUAN DEL RIO") |
| `SUCURSALNOMBRE` | char | Nombre |
| `SUCURSALULTACTUALIZACION` | datetime | Última actualización de existencias |

### 2.4 CAMPAÑA (promos de marca con PDF)
| Atributo | Tipo | Significado |
|---|---|---|
| `CAMPANAID` | int | Id campaña |
| `CAMPANAGRUPOCVE` | char | Grupo asociado |
| `CAMPANACATEG` | char | Categoría (ej. "G") |
| `CAMPANACATEGORIA` | int | Categoría num |
| `CAMPANAFECHAINICIO` | date | Vigencia desde |
| `CAMPANAFECHAFIN` | date | Vigencia hasta |
| `CAMPANARUTAPDF` | char/url | URL del PDF de campaña |

### 2.5 PROMO / REMATE (`prom*`)
| Atributo | Tipo | Significado |
|---|---|---|
| `PROMA` | date | Fecha alta promo |
| `PROMD` | date | Fecha fin promo |
| `PROMNREG` | int | N. registro promo |
| `PROMPREC` | decimal (4dec) | Precio remate |
| `PROMDDOL` | decimal | Precio remate USD |

### 2.6 PINV — precio/inventario especial (bodega BGA)
| Atributo | Tipo | Significado |
|---|---|---|
| `PINVCVE` | char | Clave |
| `PINVM05` | decimal | Inventario/precio BGA-M5 |
| `PINVM21` | decimal | Inventario/precio BGA-M21 |

### 2.7 Relaciones inferidas
```
GRUPO 1─────* ARTICULO(ALMCVE)   [por GRUCVE]
ARTICULO *────* SUCURSAL         [matriz de existencias: vCOLUMNA1..23]
ARTICULO 1────0..1 ARTICULO      [sustituto: ALMCVESUS → ALMCVE]
GRUPO 1─────* CAMPANA            [CAMPANAGRUPOCVE]
ARTICULO 1────* PROMO            [remates]
```

---

## 3. Catálogos (valores reales extraídos)

### 3.1 Categorías de cliente (`vCATEGCVE`) — **define la lista de precios aplicada**
| Id | Categoría | Id | Categoría |
|---|---|---|---|
| 1 | PISO (default) | 14 | PREMIUM PLUS |
| 2 | FLOTILLERO | 15 | ORO |
| 3 | TRANSPORTISTA | 16 | PLATA |
| 4 | MULTIMARCAS | 17 | DISTRIBUIDOR MAYORISTA MRT |
| 6 | BIB+ | 18 | GRANDES FLOTAS MRT |
| 7 | DISTRIBUIDOR MAYORISTA | 19 | TYRE PLUS |
| 8 | EMPLEADO | 20 | LICITACIONES NIVEL 1 |
| 9 | PREMIUM PLUS FLECHA | 21 | LICITACIONES NIVEL 2 |
| 10 | PLAN TU EMPRESA | 22 | LICITACIONES NIVEL 3 |
| 11 | FILIAL | 23 | CLIENTE MINERIA |
| 12 | PREMIUM | 24 | E-COMMERCE |
| | | 25 | REMOLQUERO |

### 3.2 Días de crédito (`vDIASCREDITO`)
`0` Contado (default) · `15` · `30` · `45` · `60` días.

### 3.3 Status artículo (`ALMSTAT`, combo en grid)
`G` Gamma · `F` Fuera de Gamma · `O` Obsoleta · `I` Inactiva · `R` Restringida.

### 3.4 Código de traza (`vALMCODTRA`)
`""` Seleccionar · `C-1 LISA` · `E-3` · `E-3 L-3` · `E-4` · `F-2` · `F-3` · `G-2` · `GRUA` · `IND` · `L-2` · `L-3` · `L-3/ E-3/ G-3` · `L-4` · `L-5` · `L-5 S` · `MONTACARGAS` · `R-1` · `R-1 W` · `R-3` · `R-4`.

### 3.5 Incluye IVA (`ALMIVA`) — combo (valores en respuesta por fila).

---

## 4. Sucursales y matriz de existencias

### 4.1 Sucursales (claves) — columnas dinámicas del grid `vCOLUMNA1..23`
Títulos mapeados desde `_Title`:

| Col | Clave | | Col | Clave | | Col | Clave |
|---|---|---|---|---|---|---|---|
| vCOLUMNA1 | (oculta) | | vCOLUMNA9 | (oculta) | | vCOLUMNA16 | WEB |
| vCOLUMNA2 | QRO | | vCOLUMNA10 | GDL | | vCOLUMNA17 | ALT |
| vCOLUMNA3 | CEL | | vCOLUMNA11 | SIL | | vCOLUMNA18 | BQRO |
| vCOLUMNA4 | SLP | | vCOLUMNA12 | IRC | | vCOLUMNA20 | VIGA |
| vCOLUMNA5 | AGS | | vCOLUMNA13 | LIC | | vCOLUMNA21 | BALT |
| vCOLUMNA6 | LEO | | vCOLUMNA14 | BCE | | vCOLUMNA23 | SJR |
| vCOLUMNA7 | IRA | | vCOLUMNA15 | TLA | | | |
| vCOLUMNA8 | REN | | | | | | |

Sucursales adicionales vistas en popups: **BGA**, **MRT**, **LPM**.
Lista total de claves: QRO, CEL, SLP, AGS, LEO, IRA, REN, GDL, SIL, IRC, LIC, BCE, TLA, WEB, ALT, BQRO, VIGA, BALT, SJR, BGA, MRT, LPM.

> **Nota migración:** las columnas por sucursal son **dinámicas** (visibilidad/título dependen del perfil `vPERFILID`/sucursal del usuario logueado). En destino conviene modelarlo como tabla `existencia(articulo, sucursal, cantidad, tipo)` en vez de 23 columnas fijas.

### 4.2 Tipos de reserva por sucursal (del popup `reservadoov`)
Por cada sucursal hay 6 medidas (sufijos): 
- **S** = Stock · **OV** = reservado Orden Venta · **OS** = reservado (orden surtido/salida) · **VIR** = Virtual · **EVI** = Evidencia no inventariado · **PEN** = Pendiente/Patio.

Ejemplo variables: `vQROS, vQROOV, vQROOS, vQROVIR, vQROEVI, vQROPEN` (igual para CEL, SLP, AGS, LEO, IRA, REN, GDL, SIL, IRC, LIC, BCE, TLA, WEB, ALT, BQRO, VIGA, BALT, SJR).

---

## 5. Grid principal `Grdexistencias` (id 245) — 64 columnas en orden

| # | Control | Attr/Var | Tipo | Título | Evento |
|---|---|---|---|---|---|
| 1 | Edit | GRUCVE | char | Grupo | |
| 2 | Edit | MODELOID | int | Modelo Id | |
| 3 | Imagen | vIMAGEN | — | Imagen | `e23`→verimagen |
| 4 | Imagen | vDISPONIBLE | — | Disponible (semáforo) | |
| 5 | Imagen | vFICHA | — | Ficha | `e22`→ficha PDF |
| 6 | Edit | ALMIMAGEN | svchar/url | Imagen (URL) | |
| 7 | Edit | ALMCVE | char | Clave | |
| 8 | Imagen | vSUSTITUTO | — | Sustituto | `e24`→panelsus |
| 9 | Edit | ALMNOM | char | Descripción | |
| 10 | Combo | ALMSTAT | char | Status | |
| 11 | Edit | ALMANCHO | decimal | Ancho | |
| 12 | Edit | ALMSERIE | char | Serie | |
| 13 | Edit | ALMRIN | decimal | Rin | |
| 14 | Edit | ALMNPART | char | N. Parte | |
| 15 | Edit | GRUMAR | char | Marca | |
| 16 | Edit | GRUNOM | char | Nombre | |
| 17 | Edit | GRUCLAS | char | Clase | |
| 18 | Combo | ALMIVA | char | Incluye IVA | |
| 19 | Edit | ALMPLIST | decimal | Precio Lista | |
| 20 | Check | ALMUSD | int | Dolares | |
| 21 | Edit | ALMPLUSD | decimal | P. L. Dlls | |
| 22 | Edit | vALMPLUSD | decimal | P. Lista | |
| 23 | Edit | vDOLAR | char | (tipo cambio) | |
| 24 | Edit | vDESCUENTO | decimal | Desc. | |
| 25 | Edit | vNC | decimal | % NC | |
| 26 | Edit | vPROMOCION | decimal | Promo. | |
| 27 | Edit | vPVENTA | decimal | P. Venta | |
| 28 | Edit | vIVA | decimal | Iva | |
| 29 | Edit | vPNETO | decimal | P. Neto | |
| 30 | Edit | vNCALT | decimal | Adicional | |
| 31 | Imagen | vPENREC | — | Pendiente recibir | `e25`→pendienterecibir |
| 32 | Imagen | vRESERVADO | — | En proceso | `e26`→reservadoov |
| 33 | Edit | vNCINF | decimal | ncinf | |
| 34 | Imagen | vNCPROMO | — | Campaña NC | `e27`→popupnc |
| 35 | Imagen | vVERPDF | — | Ver PDF campaña | `e21`→abrir PDF |
| 36–56 | Edit | vCOLUMNA1..23 | int | Existencia por sucursal | |
| 57 | Edit | vPINVM05 | int | BGA-M5 | |
| 58 | Edit | vPINVM21 | int | BGA-M21 | |
| 59 | Edit | vDOLAR | char | | |
| 60 | Edit | vDESCDOL | decimal | Desc $ | |
| 61 | Edit | ALMCODTRA | char | Cod Tra | |
| 62 | Edit | vPROMPREC | decimal | Remate | |
| 63 | Imagen | vEXISMICH | — | Exis Mich | `e28`→existenciamich |
| 64 | Imagen | vVENTASCAIDAS | — | Ventas Caídas | `e20`→VC |

---

## 6. Variables (104 locales `AV*` del objeto principal)

### 6.1 Filtros de entrada
`AV6almcve, AV8almnom, AV5almancho, AV11almserie, AV10almrin, AV9almnpart, AV97almcodtra, AV38gruclas, AV39grumar, AV31Conexistencias, AV128incluirRevovado, AV67categcve, AV68diascredito, AV7almcveb, AV95b`

### 6.2 Filtros por marca (checkboxes) — Auto
`AV151michelinfiltro, AV152BFFiltro, AV155UniroyalFiltro, AV156BFUniMTOFiltro, AV157OtrasMarcasFiltro, AV158RoveloFiltro, AV159ContinentalFiltro, AV160FronwayFiltro, AV161ToyoFiltro, AV162LanvigatorFiltro, AV163BridgestoneFiltro, AV164FirestoneFiltro`

### 6.3 Filtros por marca — Camión
`AV165MichelinCamionFiltro, AV166BFCamionFiltro, AV167UniroyalCamionFiltro, AV168OtrasMarcasCamionFiltro`

### 6.4 Filtros por clase
`AV169AutoCamFiltro, AV170CamionFiltro, AV171MuevetierraFiltro, AV172IndustrialFiltro, AV173AgricolaFiltro, AV174CamaraCorbFiltro, AV175MotocicletaFiltro` · `AV154HayFiltro` (flag: hay algún filtro activo)

### 6.5 Valores calculados por fila (salida del cálculo de precio)
`AV62descuento, AV63promocion, AV64pventa, AV65iva, AV66pneto, AV85dolar, AV86almplusd, AV90promprec, AV91promnreg, AV98descdol, AV129nc, AV143ncpromo, AV144ncalt, AV147ncinf, AV148PInvM21, AV149PInvM05`

### 6.6 Existencias/reservas por fila
`AV12almstock, AV110reservado, AV115penrec, AV119disponible, AV120sustituto, AV121exismich, AV118Ficha, AV92VentasCaidas`

### 6.7 Contexto / sesión / navegación
`AV70UsuarioLogin, AV75SucursalName, AV123perfilid, AV61window (popup), AV99Imagen, AV134grucve, AV135modeloid, AV136ModeloDoc, AV137campanaId, AV141verpdf`

### 6.8 Columnas dinámicas (helpers de sucursal)
`AV15Columna..AV30Columna, AV104Columna, AV113Columna, AV117columna, AV125columna, AV127columna` (mapean sucursal→columna visible según perfil)

### 6.9 Imágenes/iconos GXI (bitmaps resueltos)
`AV176Reservado_GXI, AV177Penrec_GXI, AV178Ficha_GXI, AV179Exismich_GXI, AV180Sustituto_GXI, AV184Ventascaidas_GXI, AV185Disponible_GXI, AV186Imagen_GXI, AV218Verpdf_GXI, AV219Ncpromo_GXI`

---

## 7. Eventos de servidor (17) — contrato entrada/salida

| Evento | In | Out | Acción |
|---|---|---|---|
| `GRDEXISTENCIAS.LOAD` | 169 | 104 | Carga/calcula cada fila del grid (precio, existencias, iconos, colores) |
| `'APLICAR'` | 154 | 32 | Aplica filtros, refresca grid |
| `'QUITAR FILTRO'` | 154 | 39 | Limpia filtros |
| `VCONEXISTENCIAS.ISVALID` | 154 | 31 | Validación checkbox "con existencias" |
| `'EXPORTAR TODO'` | 30 | 25 | **Exporta Excel con TODO el catálogo** |
| `'EXPORTAR PANTALLA'` | 37 | 25 | Exporta Excel de la página/filtro actual |
| `VRESERVADO.CLICK` | 26 | 25 | Abre popup `reservadoov` (desglose reservas) |
| `VPENREC.CLICK` | 26 | 25 | Abre popup `pendienterecibir` |
| `VSUSTITUTO.CLICK` | 26 | 25 | Abre popup `panelsus` (sustituto) |
| `'EXISMICH'` | 26 | 25 | Abre popup `existenciamich` (inventario Michelin) |
| `'POPUPNC'` | 26 | 25 | Abre popup `popupnc` (nota crédito campaña) |
| `'ABRIRPDF'` | 30 | 26 | Abre PDF de campaña |
| `'FICHA'` | 31 | 28 | Abre PDF ficha técnica del artículo |
| `'DESCARGAR IMAGEN'` | 27 | 25 | Descarga imagen producto |
| `'VC'` | 28 | 26 | Ventas caídas (detalle) |
| `'VC2'` | 26 | 26 | Ventas caídas (variante) |
| `ENTER` / `CANCEL` | — | — | Submit / cancelar form |

> `GRDEXISTENCIAS.LOAD` es el **corazón**: recibe filtros + contexto usuario y por cada artículo calcula precio final, descuentos, NC, existencias por sucursal, disponibilidad (semáforo) y qué iconos mostrar. Esta lógica vive en el servidor (ver §11 gaps).

---

## 8. Objetos satélite (popups) — 6

| Objeto | Servlet | Título | Entrada | Contenido |
|---|---|---|---|---|
| `reservadoov` | `com.existencias.reservadoov` | "En proceso" | `ALMCVE` | Matriz reservas por sucursal × 6 tipos (S/OV/OS/VIR/EVI/PEN) |
| `pendienterecibir` | `com.existencias.pendienterecibir` | "Pendiente Recibir" | `ALMCVE` | Stock + pendiente por sucursal (incluye BGA, MRT, LPM) |
| `panelsus` | `com.existencias.panelsus` | "Panel Sustituto" | `ALMCVE` | Artículo sustituto (`ALMCVESUS`, `ALMNOM`, `ALMNPART`) |
| `popupnc` | `com.existencias.popupnc` | "Campaña NC" | `AV147ncinf` | % nota de crédito adicional de la campaña |
| `verimagen` | `com.existencias.verimagen` | "Ver Imagen" | `ALMCVE` | Imagen del producto |
| `existenciamich` | `com.existencias.existenciamich` | "Existencia Mich" | `ALMCVE` | Consulta inventario Michelin externo (`vEXISTENCIA`, `vMENSAJE`) — probable integración con sistema/API Michelin |

Todos usan masterpage `recentlinks` (`com.existencias.recentlinks`, componente `MPW0034`).

---

## 9. Reglas visuales (UI)

### 9.1 Semáforo de disponibilidad (iconos `vDISPONIBLE`)
Dots: `green_dot.png` / `yellow_dot.png` / `red_dot.png`. Leyenda del form:
- **Verde** = Normal · **Amarillo** = En asignación · **Rojo** = Sin abasto.

### 9.2 Colores de texto
| Hex | Uso |
|---|---|
| `#1bca1b` verde | Status Gamma / valor normal |
| `#FF0A02` / `#FF0000` / `#C60B44` rojo | Alerta / sin abasto / restringido |
| `#1405cd` azul | Resaltado (promo/campaña) |
| `#808000` oliva | Variante |
| `#e5e5e5` | Fila alterna (zebra) |

> Los `Forecolor` de precios y de columnas de sucursal se calculan por fila en el servidor (p.ej. precio en rojo si hay condición especial). Regla exacta = server-side.

### 9.3 Mensajes del form
- "IMPORTANTE: Los precios mostrados pueden diferir dependiendo del descuento de cada sucursal; para el precio final verificar existencia local."
- "Los PRECIOS DE LISTA pueden variar en cuentas premium."
- "Revisar descuentos sujeto a existencias."
- Ejemplo búsqueda: `%PILOT%SPORT%`, `%185%65%15%`.

---

## 10. Fórmula de precio (inferida del flujo de datos — **verificar contra BD**)

Entradas a `GRDEXISTENCIAS.LOAD` por fila: `ALMPLIST`, `ALMPLUSD`, `ALMUSD`, categoría cliente (`AV67categcve`), días crédito (`AV68diascredito`), `ALMPPREM`, promo (`PROMPREC`), NC (`AV129nc`/`AV147ncinf`), tipo de cambio (`vDOLAR`), perfil usuario (`AV123perfilid`), sucursal.

Salidas calculadas: `vDESCUENTO`, `vPROMOCION`, `vPVENTA`, `vIVA`, `vPNETO`, `vDESCDOL`, `vNC`, `vNCALT`.

Cadena lógica aproximada:
```
precioBase   = ALMUSD ? ALMPLUSD * tipoCambio : ALMPLIST
descuento    = f(categoriaCliente, diasCredito, sucursal, perfil)   # tabla de descuentos server-side
pVenta       = precioBase * (1 - descuento) [ajustado por promo/remate si aplica]
NC           = f(campaña, categoría)                                 # nota crédito
iva          = pVenta * tasaIVA  (según ALMIVA)
pNeto        = pVenta + iva
```
**La tabla de descuentos por (categoría × crédito × sucursal) NO es visible desde el cliente.**

---

## 11. Lo que NO se puede obtener desde el frontend (gaps para resolver con BD/KB)

1. **Código de los procedimientos server-side** (GeneXus Procedures / Data Providers / Business Components): la lógica real de `GRDEXISTENCIAS.LOAD`, cálculo de precio/descuento/NC, filtros SQL. Compilado en el `.jar` de Tomcat.
2. **DDL físico** (nombres reales de tablas, índices, PK/FK, constraints). Aquí hay el **modelo lógico**, no el esquema SQL.
3. **Tabla de descuentos** por categoría cliente × días crédito × sucursal.
4. **Reglas exactas del semáforo** de disponibilidad y de los `Forecolor`.
5. **Origen de `existenciamich`**: si es API externa Michelin o tabla replicada.
6. **Permisos/perfiles** (`vPERFILID`): qué ve cada perfil, qué sucursales/columnas se ocultan.
7. **Datos reales** del catálogo (~13,220 artículos): extraíbles por scraping paginado o botón "Exportar Todo", pero requieren correr contra el servidor (pendiente de autorización).

### Cómo cerrar los gaps
- Acceso de solo-lectura a la BD → confirmar DDL y tabla de descuentos.
- O exportar el catálogo completo vía "Exportar Todo" (Excel) → poblar el modelo destino.
- O acceso al KB de GeneXus → ver procedimientos.

---

## 12. Insumos para la migración (referencia, sin implementar)

**Modelo destino sugerido (normalizado):**
```
articulo(alm_cve PK, alm_nom, ancho, serie, rin, npart, stat, cod_tra,
         grupo_id FK, p_lista, p_lista_usd, usd_flag, iva_flag, imagen_url, sustituto_cve)
grupo(gru_cve PK, nombre, marca, clase, modelo_id)
sucursal(suc_id PK, clave, nombre, ult_actualizacion)
existencia(alm_cve FK, suc_id FK, stock, reserv_ov, reserv_os, virtual, evi_noinv, pendiente)  # PK compuesta
categoria_cliente(categ_cve PK, nombre)
descuento(categ_cve FK, dias_credito, suc_id FK, pct)   # ← requiere datos de BD
campana(campana_id PK, grupo_cve, categ, fecha_ini, fecha_fin, ruta_pdf, nc_pct)
promo(alm_cve FK, fecha_a, fecha_d, precio_remate, precio_remate_usd)
pinv(alm_cve FK, m05, m21)
```

**Endpoints/pantallas a reconstruir:** 1 listado maestro (filtros + grid paginado + export Excel) + 6 popups (reservas, pendiente recibir, sustituto, campaña NC, imagen, existencia Michelin).

**Capa API sugerida (destino):** REST
`GET /articulos?clave&desc&ancho&serie&rin&npart&categoria&credito&marca[]&clase[]&conExistencia&page` → fila con precio calculado + existencias por sucursal.
`GET /articulos/{cve}/reservas` · `/pendiente` · `/sustituto` · `/campana-nc` · `/imagen` · `/existencia-michelin`.
`GET /export/todo.xlsx` · `/export/pantalla.xlsx`.

---

## 13. Artefactos recolectados (para re-análisis)
En scratchpad de la sesión (`/site`):
`main.html`, `existenciasgenerales.js` (+ `eg.pretty.js` formateado), `gxcfg.js`, `gxstate.txt` (GXState decodificado), `evtparms.txt` (I/O de eventos), `model_attrs.tsv`, `phys_attrs.tsv`, y HTML+JSON de los 6 popups. Script extractor: `extract.js`, `htmlextract.js`.

---
*Reconstrucción por ingeniería inversa del cliente web. Marcado explícitamente lo verificable vs. lo inferido. Los puntos del §11 deben confirmarse con acceso a BD/KB antes de implementar.*

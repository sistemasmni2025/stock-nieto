# Cotizador fase 2: asesores, cliente y vehículo del ERP, accesorios y servicios

Fecha: 2026-10-15. Estado: implementado (2026-10-19), pendiente de revisión del usuario.

## Contexto

Hoy las cotizaciones se hacen en un Excel (ver `Downloads/EXCEL COTIZACION.xlsx`): datos de la sucursal,
cliente, unidad/placas/económico/km, renglones de llantas + válvulas, balanceo, montaje y alineación con
precio capturado a mano, IVA 16 %, garantía y firma del asesor (puesto, teléfono con extensión, celular,
correo). La app de servicio (Multiservicios, Android + backend FastAPI) es la fuente del flujo real:
login del asesor, cliente y vehículos desde el ERP de la sucursal, km y observaciones a mano.

Hallazgos que sustentan este diseño (consultas de solo lectura del 2026-10-15):

- `aclientesos` (ERP de cada sucursal, `http://<host>:8080/mllnt/servlet/aclientesos`, acción
  `MultiJavaaction/ACLIENTESOS.Execute`). Parámetro `Tp`:
  - `A` asesores de piso (`apisocve`, `apisonom`) — lectura.
  - `C` busca clientes por `Criterio` (clave, nombre, razón social, régimen, RFC, domicilio, correo,
    teléfono, `Categoria` "  21 LICITACIONES NIVEL2", `DiasCredito`, `AgeCve`/`AgeNom`, `LPClave`) — lectura.
  - `V` vehículos del cliente (`Clicvein`): placas, marca, modelo, año, color, motor, serie — lectura.
  - `P` registra vehículo y `N` registra cliente — **escriben: prohibidos**.
- La clave de asesor (`apisocve`) se repite entre sucursales: el asesor se identifica por sucursal + clave.
- `awspv` (precio de venta por cliente y clave) coincide al centavo con nuestro motor
  (BLT-695: Piso contado $5,670.00; Licitaciones nivel 2, 30 días $4,989.60). Devuelve también el costo
  (`Mfpcos`), que nunca se muestra. Los servicios S034/S035/MN056 devuelven $0: **no hay precio de
  servicios en el ERP de Multillantas**.
- `awsoservicio` crea la orden de servicio en el ERP — **prohibido** en esta fase.

## Alcance

### 1. Quién cotiza (reemplazado por el login)

> **Reemplazado:** esta sección describía una solución provisional sin login. Ya no aplica: quien cotiza es
> el usuario que inició sesión, y la sucursal y la clave de asesor de piso salen de la sesión
> (ver `2026-10-19-login-roles-design.md`). Lo siguiente se conserva solo como antecedente.

- "¿Quién cotiza?": sucursal → asesores de piso del ERP de esa sucursal (`aclientesos` Tp `A`).
  Se omiten Renovado (solo "MECANICO MRT") y sucursales cuyo ERP no responde.
- Identidad del asesor en la cotización: `asesor_sucursal_id`, `asesor_clave` (apisocve) y
  `asesor_nombre` (copia al guardar). Se recuerda en el equipo.
- Se quita "Solo mi cartera". "Solo las mías" en Mis cotizaciones filtra por sucursal + clave.
- **Perfil del asesor (puesto, teléfono, extensión, celular, correo): se pospone al login.** El usuario
  indicó que la app de servicio maneja credenciales por asesor para que nadie actúe a su nombre; sin
  login, cualquiera podría editar el perfil de otro. Mientras tanto el PDF muestra nombre del asesor,
  "Asesor de servicio" y los datos de contacto de la sucursal.

### 2. Cliente y vehículo

- Búsqueda de cliente **solo en el ERP de la sucursal del asesor** (Tp `C`). La tabla `cliente` de
  existencias y los asociados ya no se usan en el cotizador.
- Al elegirlo: datos fiscales, correo, teléfono, categoría (id numérico tomado del texto `Categoria`)
  y días de crédito. Las condiciones siguen bloqueadas; "condiciones especiales" con motivo como hoy.
- Al guardar, el servidor vuelve a pedir categoría y crédito al ERP de la sucursal
  (`acategoriacliente`, ya autorizado) y aplica el mismo candado de fase 1.
- Si no aparece: "Cliente de mostrador" (Piso, contado).
- Vehículo: lista del cliente (Tp `V`), sin repetidos (misma placa + marca + modelo + año), o
  "Sin vehículo". No se dan de alta vehículos (eso lo hace la app de servicio).
- Captura manual: kilometraje (entero, opcional) y observaciones (texto, opcional, hasta 500).

### 3. Partidas

Cada partida tiene `tipo`:

- `llanta` y `accesorio`: artículos de `almcat` con el motor de precios actual. Accesorio = clase `L`.
  El buscador del cotizador agrega el filtro "Accesorios".
- `servicio` (esqueleto, **precio libre** por decisión del usuario): descripción (hasta 100), cantidad
  y precio unitario antes de IVA, capturados por el asesor; IVA 16 %. Se guarda tal cual en la
  cotización y queda registrado quién lo capturó. Sin catálogo hasta que se investigue cómo se manejan.
- Totales: subtotal = Σ precio sin IVA × cantidad; IVA = Σ IVA; total = subtotal + IVA (servicios con 16 %).

### 4. PDF

- Encabezado: empresa y **sucursal** (dirección y teléfono desde `SUCURSALES_CONTACTO_JSON`).
- Cliente completo; vehículo (marca, modelo, año, placas), km y observaciones.
- Partidas agrupadas: Llantas, Accesorios, Servicios.
- Firma: nombre del asesor, "Asesor de servicio", sucursal y su teléfono.
- Leyendas configurables en `server/textos-cotizacion.js`: "Garantía 90 días ante defecto de fábrica"
  y "Precios sujetos a cambio sin previo aviso".

### 5. Seguridad con el ERP

- `server/erp.js`: se agrega `aclientesos` a la lista blanca **solo con Tp `A`, `C` y `V`**; cualquier
  otro valor lanza error antes de enviar. `awsoservicio`, `aoventa`, `awspv` y altas siguen fuera.
- Host del servicio: el mismo de `acategoriacliente` de la sucursal en `ws-hosts.json`
  (`/mllnt/servlet/aclientesos`). Sin respaldo a Celaya: si la sucursal no tiene ERP configurado, error.
- Solo se consulta el ERP de la sucursal de quien cotiza.
- Respuestas en caché: asesores 10 min, búsquedas de cliente 60 s, vehículos 5 min.

### 6. Datos (base local `stock_nieto_local`)

- `sn_cotizacion`: agregar `asesor_sucursal_id`, `asesor_clave`, `asesor_nombre`, `cliente_rfc`,
  `cliente_razon`, `veh_placas`, `veh_marca`, `veh_modelo`, `veh_anio`, `veh_color`, `veh_km`,
  `observaciones`. `registra` se conserva para cotizaciones viejas.
- `sn_cotizacion_detalle`: agregar `tipo` (`llanta|accesorio|servicio`); para servicio la clave es
  vacía y se guardan descripción, cantidad y precio capturados.

## Fuera de esta fase

Login real y perfil del asesor; catálogo y precio de servicios; "Vender" (crear orden en el ERP);
inspección, fotos y firmas de la app de servicio; consulta en vivo a Michelin.

## Pruebas

- Parseo de respuestas de `aclientesos` (A, C, V) con fixtures guardados de las consultas reales.
- Candado: `Tp` distinto de A/C/V es rechazado sin hacer petición.
- Categoría desde texto ("        21 LICITACIONES NIVEL2" → 21).
- Deduplicación de vehículos.
- Cálculo de totales con llantas + accesorios + servicios libres.
- PDF con vehículo, servicios y leyendas (se genera sin error y contiene los textos).

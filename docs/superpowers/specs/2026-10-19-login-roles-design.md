# Login, roles y sesión única

Fecha: 2026-10-19. Estado: diseño aprobado por el usuario.
Relacionado: `2026-10-15-cotizador-fase2-design.md` (se implementa después de este; depende del login).

## Contexto

La app de servicio (backend FastAPI de Multiservicios, servidor 51.79.17.52) ya tiene login de los mismos
asesores de Multillantas: tabla `usuario` (clave, nombre, apellidos, correo, contraseña bcrypt, estatus,
`UsuarioClavePiso` = clave de asesor de piso del ERP) y `acceso` (sucursales por usuario, con IP/DNS del
ERP). Decisión: Stock Nieto tiene **login propio con el mismo modelo**, arrancando con una copia única de
esos usuarios **sin contraseñas** (opción C). Stock Nieto no llama a esa API (viaja en `http` por
internet y depende de otro servidor).

## Acceso

- **Público, sin sesión (igual que GeneXus):** vista Inventario completa — existencias, reservas,
  precios con "Precios para", ficha técnica, Excel y registrar venta caída.
- **Con sesión:** Mostrador y Cotización (cotizador, Mis cotizaciones, PDF, mostrar al cliente, correo,
  descartar). Los botones se ven siempre; sin sesión abren el inicio de sesión.
- El servidor valida sesión y rol en cada petición; la interfaz solo oculta o deshabilita.

## Roles

| Rol | Puede |
|---|---|
| `asesor` | Mostrador; cotizar en su sucursal activa; ver y operar solo sus cotizaciones |
| `gerente` | Lo del asesor + ver todas las cotizaciones de sus sucursales + autorizar condiciones especiales |
| `admin` | Todo, en todas las sucursales + pantalla Usuarios (alta, rol, sucursales, clave de piso, contraseña temporal, activar/desactivar, bitácora) |

## Datos (base local `stock_nieto_local`)

- `sn_usuario`: `id`, `clave` (único, mayúsculas), `nombre`, `apellidos`, `correo`, `rol`
  (`asesor|gerente|admin`), `activo`, `password_hash` (bcrypt, null = sin contraseña),
  `debe_cambiar` (bool), `intentos_fallidos`, `bloqueado_hasta`, `origen` (`app|manual`),
  `creado`, `actualizado`. Perfil (para el PDF, editable por el propio usuario): `puesto`,
  `telefono`, `extension`, `celular`.
- `sn_usuario_sucursal`: `usuario_id`, `sucursal_id` (ids de existencias), `clave_piso` (apisocve del
  ERP de esa sucursal, puede ser null), PK (`usuario_id`, `sucursal_id`).
- `sn_sesion`: `id`, `token_hash` (SHA-256 del token, único), `usuario_id`, `sucursal_id` activa,
  `activa` (solo una con 1 por usuario; se garantiza al iniciar sesión), `motivo_cierre`
  (`otra_sesion|expirada|logout|reset_admin|desactivado`), `creada`, `ultimo_uso`, `ip`, `agente`.
  Las sesiones cerradas se conservan para poder decirle al dispositivo anterior por qué se cerró.
- `sn_bitacora_acceso`: `id`, `usuario_id` o `clave` intentada, `evento`
  (`login_ok|login_fallido|bloqueo|cambio_password|logout|sesion_reemplazada|expirada|reset_admin`),
  `ip`, `agente`, `fecha`.

## Contraseñas

- bcrypt (costo 12), mínimo 8 caracteres, no igual a la clave del usuario.
- Contraseña temporal: la genera o escribe el admin, se muestra **solo al guardarla** y fija
  `debe_cambiar = 1`. Con `debe_cambiar` la sesión solo permite cambiar la contraseña.
- Nadie puede ver contraseñas: se guarda solo el hash. El admin puede restablecer (nueva temporal).
- 5 intentos fallidos seguidos → bloqueo 15 minutos (`bloqueado_hasta`), registrado en bitácora.

## Sesión

- Token aleatorio de 32 bytes en cookie `sn_sesion` (`HttpOnly`, `SameSite=Lax`, `Secure` cuando se
  sirva por https). En la base se guarda solo su hash.
- **Una sesión activa por usuario:** al iniciar sesión se borra la anterior y se registra
  `sesion_reemplazada`. El dispositivo anterior recibe 401 con motivo `otra_sesion` y la pantalla
  muestra "Tu sesión se abrió en otro dispositivo" y regresa a Inventario.
- Inactividad 30 minutos (`SESION_INACTIVIDAD_MIN`, configurable) → 401 con motivo `expirada`.
- Usuarios con varias sucursales eligen la sucursal activa al entrar (y pueden cambiarla después).
- Protección CSRF: las peticiones que modifican exigen el encabezado `X-Stock-Nieto: 1` (no se puede
  mandar desde otro sitio sin CORS).

## API

- `POST /api/auth/login` {clave, password} → usuario, rol, sucursales, `debe_cambiar`.
- `POST /api/auth/logout`, `GET /api/auth/yo`, `POST /api/auth/password` {actual, nueva},
  `POST /api/auth/sucursal` {sucursal_id}, `PUT /api/auth/perfil`.
- Admin: `GET/POST/PUT /api/usuarios`, `POST /api/usuarios/:id/password-temporal`,
  `GET /api/usuarios/bitacora`, `POST /api/usuarios/importar`.
- Middleware `requiereSesion(roles?)` en rutas de cotizador, clientes y asesores; las de Inventario
  (artículos, detalle, ficha, Excel, venta caída, catálogos, imágenes) siguen públicas. Venta caída usa
  el usuario de la sesión cuando existe.

## Importación inicial

- En el servidor de la app se exporta (comando que se le da al usuario) a JSON: usuarios activos con
  clave, nombre, apellidos, correo, estatus, `UsuarioClavePiso` y sus accesos con
  `SucursalNombre`, `SucursalDNS`/`SucursalIP`. **Sin contraseñas.**
- `POST /api/usuarios/importar` (o script `server/scripts/importar-usuarios.js`): empareja la sucursal
  por host del ERP (`ws-hosts.json`) o nombre; valida la clave de piso contra los asesores del ERP de
  esa sucursal (`aclientesos` Tp A); reporta los que no emparejan. Todos entran como `asesor`, sin
  contraseña, `origen = app`. Idempotente por `clave`.

## Interfaz

- Encabezado: "Iniciar sesión" o "Nombre, sucursal" + menú (Mi perfil, Cambiar contraseña, Cambiar
  sucursal, Usuarios si es admin, Cerrar sesión).
- Pantalla de inicio de sesión (modal), pantalla de cambio obligatorio de contraseña, Mi perfil,
  Usuarios (lista con filtros, alta/edición, contraseña temporal, bitácora).
- El selector provisional "¿Quién cotiza?" se elimina: la cotización toma usuario, sucursal activa y
  clave de piso de la sesión.

## Fuera de alcance

Recuperación por correo (no hay SMTP), doble factor, login con la API de la app.

## Pruebas

- Sin sesión: cotizador, clientes, asesores y cotizaciones responden 401; Inventario responde 200.
- Asesor no puede autorizar especiales ni ver cotizaciones de otro; gerente sí en su sucursal.
- Contraseña temporal obliga a cambiarla; bloqueo tras 5 fallos; hash nunca sale en ninguna respuesta.
- Segundo login invalida la primera sesión (`otra_sesion`); inactividad → `expirada`.
- Importación: empareja sucursales, valida clave de piso, es idempotente.

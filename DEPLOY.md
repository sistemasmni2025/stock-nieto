# Despliegue de Stock Nieto en Multi2

Servidor: Multi2 (`multillantasnieto.net`), Debian + Apache 2.4 + pm2 (como root) + MySQL 5.7.32.

```
Navegador ──HTTPS──> Apache (443) ──/stock/──> Node 20  127.0.0.1:4300 ──> MySQL localhost
                                                                         ├─ existencias, mllnt  (SOLO LECTURA)
                                                                         └─ stock_nieto_local   (usuarios, sesiones, cotizaciones)
```

- Ruta: `/var/www/stock_nieto`. Proceso pm2: `stock-nieto`. Puerto **4300**, que estaba libre el 2026-12-07 (`ss -tlnp`).
- Ya están ocupados 4000, 4100, 4200, 4210, 8000, 8001, 8005, 8010, 8020, 8030, 8040, 8080-8084, 9005 y 9009.
- **Regla de oro.** Las bases `existencias` y `mllnt` solo se leen.
  - El servidor no arranca si el usuario de lectura tiene algún permiso de escritura.
  - Tampoco arranca si el usuario de escritura tiene permisos fuera de `stock_nieto_local`.
- **Nunca uses `pm2 restart all`.** En este servidor hay otras apps en producción.

## 0. Node 20 solo para esta app

Multi2 tiene Node 18.20.8, y Stock Nieto necesita Node 20 o más nuevo (lo exigen sharp 0.35 y nodemailer 10). El Node del sistema **no se toca**. Se instala un Node 20 aparte en `/opt/node20`, y solo pm2 lo usa para esta app.

```bash
ldd --version | head -1          # glibc 2.28 o más (Debian 10+)
uname -m                         # x86_64
cd /opt
curl -fsSLO https://nodejs.org/dist/v20.19.4/node-v20.19.4-linux-x64.tar.xz
tar -xJf node-v20.19.4-linux-x64.tar.xz && mv node-v20.19.4-linux-x64 node20 && rm node-v20.19.4-linux-x64.tar.xz
/opt/node20/bin/node -v          # v20.19.4
node -v                          # sigue en v18.20.8 (las demás apps no cambian)
```

## 1. Base de datos (solo la primera vez)

Esto crea una base **nueva** y dos usuarios. No modifica ninguna base existente. Genera dos contraseñas largas y distintas, y guárdalas solo en el `.env` del paso 3.

```bash
mysql -u root -p < /var/www/stock_nieto/sql/stock_nieto_local.sql     # CREATE DATABASE stock_nieto_local + tabla ventascaidas
mysql -u root -p
```

```sql
-- Lectura: solo SELECT sobre producción
CREATE USER 'sn_lectura'@'localhost' IDENTIFIED BY 'CONTRASEÑA_LECTURA';
CREATE USER 'sn_lectura'@'127.0.0.1' IDENTIFIED BY 'CONTRASEÑA_LECTURA';
GRANT SELECT ON existencias.* TO 'sn_lectura'@'localhost';
GRANT SELECT ON existencias.* TO 'sn_lectura'@'127.0.0.1';
GRANT SELECT ON mllnt.* TO 'sn_lectura'@'localhost';
GRANT SELECT ON mllnt.* TO 'sn_lectura'@'127.0.0.1';

-- Escritura: solo su base propia
CREATE USER 'sn_app'@'localhost' IDENTIFIED BY 'CONTRASEÑA_APP';
CREATE USER 'sn_app'@'127.0.0.1' IDENTIFIED BY 'CONTRASEÑA_APP';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX ON stock_nieto_local.* TO 'sn_app'@'localhost';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX ON stock_nieto_local.* TO 'sn_app'@'127.0.0.1';

SHOW GRANTS FOR 'sn_lectura'@'127.0.0.1';   -- solo USAGE y SELECT
SHOW GRANTS FOR 'sn_app'@'127.0.0.1';       -- solo USAGE y stock_nieto_local.*
```

## 2. Subir archivos (WinSCP)

Primero compila en la PC: `cd frontend && npm run build`.

Luego, de `C:\Users\SISTEMAS\Claude\Stock_Nieto\` a `/var/www/stock_nieto/`, sube **solo** esto:

| Subir | Para qué |
|---|---|
| `server/` (sin `server/test/`) | API |
| `frontend/dist/` | la app compilada |
| `frontend/public/img/` | logo e imágenes que usa el PDF de cotización |
| `sql/` | creación de la base (paso 1) |
| `package.json`, `package-lock.json` | dependencias |

Máscara de exclusión en WinSCP: `node_modules/; .env; .env.*; server/test/; .cache/`.

No subas `node_modules`, `.env`, `.env.espejo-local`, `docs/`, `mockup/`, `graphify-out/`, `.claude/` ni `.superpowers/`.

## 3. Instalar y configurar

```bash
cd /var/www/stock_nieto
PATH=/opt/node20/bin:$PATH npm ci --omit=dev        # con Node 20 (sharp baja su binario para linux-x64)
find /var/www -maxdepth 6 -type d -name tires 2>/dev/null     # carpeta de fotos de llantas → TIRES_DIR
find /var/www -maxdepth 4 -name ws-hosts.json 2>/dev/null     # hosts del ERP por sucursal → WS_HOSTS_FILE
nano .env && chmod 600 .env
```

Si no aparece `ws-hosts.json`, súbelo desde `C:\Users\SISTEMAS\Claude\Existencias\ws-hosts.json` a `/var/www/stock_nieto/ws-hosts.json`.

`.env` de producción. Las claves que no aparecen aquí toman su valor por defecto:

```ini
PORT=4300

DB_READ_HOST=127.0.0.1
DB_READ_PORT=3306
DB_READ_USER=sn_lectura
DB_READ_PASS=CONTRASEÑA_LECTURA
DB_READ_DB=existencias

DB_WRITE_HOST=127.0.0.1
DB_WRITE_PORT=3306
DB_WRITE_USER=sn_app
DB_WRITE_PASS=CONTRASEÑA_APP
DB_WRITE_DB=stock_nieto_local

MICH_SCHEMA=mllnt
TIRES_DIR=/ruta/que/dio/find/tires
WS_HOSTS_FILE=/var/www/stock_nieto/ws-hosts.json
GENEXUS_URL=http://multillantasnieto.net:8081
# Local: la contraseña de Sistema Web no sale del servidor (antes viajaba por http a la IP pública)
AUTH_SISTEMAWEB=on
SISTEMAWEB_URL=http://127.0.0.1:8081/SistemaWeb

SESION_INACTIVIDAD_MIN=30
COOKIE_SEGURA=on

# Correo: mientras MAIL_PRUEBA tenga valor, TODO se manda ahí. MAIL_REAL=on solo con autorización.
MAIL_HOST=
MAIL_PORT=587
MAIL_USER=
MAIL_PASS=
MAIL_FROM=Multillantas Nieto <cotizaciones@mni.com.mx>
MAIL_PRUEBA=
MAIL_REAL=off
```

`GENEXUS_URL` se queda con el dominio público porque las rutas de los PDF de campaña guardadas en la base usan `multillantasnieto.net:8081`.

```bash
PATH=/opt/node20/bin:$PATH npm run migrar                     # tablas sn_* (idempotente)
PATH=/opt/node20/bin:$PATH node server/index.js               # prueba en primer plano:
#   [db] lectura 127.0.0.1/existencias — verificado SOLO LECTURA
#   Stock Nieto en http://localhost:4300        → Ctrl+C
```

Usuarios. Asesores y gerentes entran con su usuario de Sistema Web, pero necesitan una fila local con su rol y sus sucursales. Elige **una** de estas dos opciones:

- **A. Llevarte los usuarios que ya configuraste en tu PC** (roles, gerentes y sucursales).
  - En la PC: `mysqldump -u root -p stock_nieto_local sn_usuario sn_usuario_sucursal > usuarios.sql`.
  - Sube el archivo y en Multi2 corre `mysql -u root -p stock_nieto_local < usuarios.sql`. Luego borra `usuarios.sql` de los dos lados.
- **B. Empezar limpio.** Crea el admin e importa los asesores de piso del ERP; esto solo lee el ERP:

```bash
PATH=/opt/node20/bin:$PATH node -e "require('./server/auth/usuarios').crearUsuario({clave:'ADMIN',nombre:'Administrador',rol:'admin'},0).then(r=>require('./server/auth/usuarios').asignarTemporal(r.usuario.id,0,{})).then(t=>{console.log('Temporal:',t.temporal);process.exit(0)})"
PATH=/opt/node20/bin:$PATH node server/scripts/importar-asesores-erp.js            # vista previa
PATH=/opt/node20/bin:$PATH node server/scripts/importar-asesores-erp.js --aplicar  # crea los que falten
```

Después, marca a los gerentes desde **Usuarios** en la app.

## 4. pm2

```bash
cd /var/www/stock_nieto
pm2 start server/index.js --name stock-nieto --interpreter /opt/node20/bin/node --cwd /var/www/stock_nieto
pm2 save
curl -s http://127.0.0.1:4300/api/salud          # {"ok":true,"sincronizado":"..."}
```

## 5. Apache

```bash
cp /etc/apache2/sites-enabled/multillantasnieto-le-ssl.conf /root/multillantasnieto-le-ssl.conf.$(date +%F)
nano /etc/apache2/sites-enabled/multillantasnieto-le-ssl.conf
```

Dentro del `<VirtualHost *:443>`, junto al bloque de `/kpis/`:

```apache
    RedirectMatch ^/stock$ /stock/
    <Location /stock/>
        ProxyPass        http://127.0.0.1:4300/
        ProxyPassReverse http://127.0.0.1:4300/
    </Location>
```

```bash
apachectl configtest        # Syntax OK; si no, restaura el respaldo
systemctl reload apache2
curl -sI https://multillantasnieto.net/stock/ | grep -iE "^HTTP|content-security|x-frame|nosniff|strict-transport"
```

Abre `https://multillantasnieto.net/stock/`, entra como admin y revisa tres cosas: el inventario, una cotización con su PDF y la ficha técnica de una llanta.

## Actualizar después

1. `cd frontend && npm run build` en la PC.
2. Sube por WinSCP `server/` y `frontend/dist/`, y también `package*.json` si cambiaron.
3. Si cambió `package-lock.json`: `PATH=/opt/node20/bin:$PATH npm ci --omit=dev`.
4. `PATH=/opt/node20/bin:$PATH npm run migrar`.
5. `pm2 restart stock-nieto`. Solo esta app.
6. `curl -s http://127.0.0.1:4300/api/salud`.

## Seguridad que trae la app

- **Encabezados:** CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy` y HSTS (con `COOKIE_SEGURA=on`). Las respuestas de la API van con `no-store`.
- **Cookie de sesión:** `HttpOnly`, `SameSite=Lax` y `Secure`. Una sola sesión por usuario. Se cierra a los 30 min de inactividad y, como máximo, a las 12 h.
- **Login:**
  - Límite de 30 intentos por IP cada 15 min.
  - La cuenta se bloquea 15 min tras 5 fallos, con un conteo que no se salta con peticiones en paralelo.
  - Nunca se manda a Sistema Web una contraseña vacía.
- **Límites por IP o por usuario:** export Excel 20 cada 10 min y como mucho 2 a la vez; PDFs 120 cada 10 min; ventas caídas 40 por hora; correos de cotización 60 al día por asesor (cada envío queda en el log de pm2).
- **Proxy de PDFs:** solo pide archivos `.pdf` al host de GeneXus, sin query string, sin seguir redirecciones y con un tope de 25 MB.
- **Cotizaciones:**
  - Precios, sucursal y asesor salen siempre del servidor.
  - Las condiciones del ERP solo valen si el nombre del cliente corresponde a esa clave en el ERP.
  - Un servicio con precio fuera de catálogo requiere autorización del gerente.
- **Bases de datos:** se verifica al arrancar que el usuario de lectura no pueda escribir y que el de escritura no tenga permisos fuera de `stock_nieto_local`.
- **Dependencias:** `npm audit` deja solo 7 avisos moderados, todos de la cadena de exceljs (`glob` CLI y `uuid` v3/v5 con buffer). La app no usa esas funciones y el arreglo implicaría degradar exceljs a 3.x.

# Stock Nieto

Consulta de existencias y precios para asesores y almacén de Multillantas Nieto.
Reemplaza la carátula de "Existencias Generales" (GeneXus). Vistas **Mostrador** e **Inventario**.

## Regla de oro

Producción es **solo lectura**. El backend:
- solo ejecuta `SELECT` / `SHOW` / `WITH` en la base de lectura (`server/db.js`, función `leer`);
- al arrancar revisa `SHOW GRANTS` del usuario de lectura (si la base no es local) y se niega a iniciar si puede escribir;
- la única escritura (ventas caídas) va a otra conexión y solo a una base local.

## Arranque local

```bash
npm install
npm install --prefix frontend
cp .env.example .env        # llenar credenciales (espejo local o usuario de solo lectura)
npm run build --prefix frontend
npm start                   # http://localhost:4100
```

Desarrollo con recarga: `npm run dev` (API en 4100) y `npm run dev --prefix frontend` (Vite en 5180, con proxy a la API).

Base local de pruebas para ventas caídas: `sql/stock_nieto_local.sql` (solo en 127.0.0.1).

## Pruebas

```bash
npm test
```

Incluye precios contra valores reales del panel viejo, intérprete de búsqueda, catálogos, consulta de artículos (contra la base configurada), Excel y ventas caídas.

## Estructura

- `server/` — API Express: `db.js` (candados), `precios.js` (motor CalcularPrecios de Nieto 360°), `busqueda.js`, `catalogos.js`, `articulos.js`, `exportar.js`, `ventasCaidas.js`, `imagenes.js` (miniaturas WebP en `.cache/img`).
- `frontend/` — React + Vite + Tailwind.
- `docs/superpowers/` — diseño y plan. `mockup/` — maqueta aprobada.

## Pendiente antes de desplegar

- Acceso de solo lectura a producción (`espejo_ro`), hoy solo desde la IP de la red cableada.
- Inventario Michelin M5/M21 (`mllnt.productosinvmich`): falta `GRANT SELECT` para `espejo_ro`; se muestra "no disponible".
- Ventas caídas en producción: hoy se guardan en la base local; autorizar explícitamente la escritura en `ventascaidas`.
- Primer administrador (base local):
  1. `npm run migrar`
  2. Crear el admin con el comando del plan (Task 7, Step 6), copiado tal cual:

```bash
node -e "require('./server/scripts/migrar').migrar({log:()=>{}}).then(()=>require('./server/auth/usuarios').crearUsuario({clave:'ADMIN',nombre:'Administrador',rol:'admin'},0)).then(r=>require('./server/auth/usuarios').asignarTemporal(r.usuario.id,0,{})).then(t=>{console.log('Temporal:',t.temporal);process.exit(0)})"
```

- Asesores: se crean desde los asesores de piso del ERP de cada sucursal (solo lectura) con
  `node server/scripts/importar-asesores-erp.js` (vista previa) y `--aplicar` (crea los que falten; los existentes no se tocan).
  Clave de entrada = inicial del nombre + apellido paterno (convención de la app de servicio). Sin contraseña: el admin asigna una temporal en Usuarios.
  La base de la app de servicio solo tenía usuarios de prueba; `importar-usuarios.js` queda por si algún día se requiere.
- Consulta en vivo a Michelin (ventana ExistenciaMich de GeneXus: servicio Exagano, solo perfiles 17 y 1, marcas MI/UN/BF). Confirmar con Sistemas el consecutivo `parametro.parametroExistenciaMich`, porque GeneXus lo actualiza en producción.
- Catálogo de servicios con precio (hoy el precio del servicio lo captura el asesor).
- Proceso de venta ("Vender").
- Correo (SMTP y dirección de prueba), datos de la empresa y sucursales para el PDF, y vigencia de la cotización.

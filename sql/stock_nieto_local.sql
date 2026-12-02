-- Base LOCAL de pruebas de Stock Nieto. Nunca se ejecuta contra producción.
-- Estructura idéntica a existencias.ventascaidas de producción (leída de
-- information_schema con el usuario de solo lectura el 2026-10-14).
-- Ojo: en producción VentasCaidasId NO es autoincremental (lo asigna GeneXus).
CREATE DATABASE IF NOT EXISTS stock_nieto_local CHARACTER SET utf8mb4;
USE stock_nieto_local;
DROP TABLE IF EXISTS ventascaidas;
CREATE TABLE ventascaidas (
  VentasCaidasId int(11) NOT NULL,
  VentasCaidasFecha date NOT NULL,
  VentasCaidasCliente varchar(90) NOT NULL,
  VentasCaidasCantidad decimal(11,2) NOT NULL,
  VentasCaidasConcepto char(1) NOT NULL,
  VentasCaidasComentario char(50) NOT NULL,
  VentasCaidasEfectuada char(1) NOT NULL,
  VentasCaidasFechaVenta date NOT NULL,
  VentasCaidasFactura bigint(20) NOT NULL,
  VentasCaidasRemplazoVenta char(1) NOT NULL,
  SucursalVcId smallint(6) NOT NULL,
  AlmCveVc char(7) NOT NULL,
  UsuarioLoginVc char(20) NULL,
  VentasCaidasInfo varchar(1000) NULL,
  VentasCaidasOrdEmb bigint(20) NULL,
  VentasCaidasBod05 bigint(20) NULL,
  VentasCaidasBod21 bigint(20) NULL,
  VentasCaidasBackOrd bigint(20) NULL,
  VentasCaidasGama bigint(20) NULL,
  PRIMARY KEY (VentasCaidasId),
  KEY (SucursalVcId), KEY (AlmCveVc), KEY (UsuarioLoginVc)
);

-- Cotizaciones de Stock Nieto (tablas propias, solo base local mientras se define el proceso real).
CREATE TABLE IF NOT EXISTS sn_cotizacion (
  id INT AUTO_INCREMENT PRIMARY KEY,
  fecha DATETIME NOT NULL,
  sucursal CHAR(5) NOT NULL,              -- clave de la sucursal que cotiza (QRO, CEL...)
  registra CHAR(20) NOT NULL,             -- asesor que cotiza
  cliente_clave INT NOT NULL DEFAULT 0,   -- 0 = cliente de mostrador (como GeneXus)
  cliente_nombre VARCHAR(90) NOT NULL,
  cliente_rfc VARCHAR(20) NOT NULL DEFAULT '',
  cliente_email VARCHAR(100) NOT NULL DEFAULT '',
  cliente_telefono VARCHAR(25) NOT NULL DEFAULT '',
  categoria SMALLINT NOT NULL,
  dias_credito SMALLINT NOT NULL,
  condiciones_fuente CHAR(10) NOT NULL DEFAULT 'manual',  -- erp | base | manual | mostrador
  sucursal_id SMALLINT NOT NULL DEFAULT 0,                 -- sucursal del asesor (de la tabla asesor)
  erp_categoria SMALLINT NOT NULL DEFAULT 1,               -- condiciones que dio el ERP (auditoría)
  erp_dias_credito SMALLINT NOT NULL DEFAULT 0,
  condiciones_especiales TINYINT NOT NULL DEFAULT 0,        -- 1 = distintas a las del ERP
  motivo_condiciones VARCHAR(300) NOT NULL DEFAULT '',
  autorizada TINYINT NOT NULL DEFAULT 0,
  autorizo CHAR(20) NOT NULL DEFAULT '',
  origen_sucursal_id SMALLINT NOT NULL DEFAULT 0,          -- referencia: condiciones del cliente en su sucursal de origen
  origen_categoria SMALLINT NOT NULL DEFAULT 0,             --   (no se aplican; solo auditoría)
  origen_dias_credito SMALLINT NOT NULL DEFAULT 0,
  subtotal DECIMAL(12,2) NOT NULL,
  iva DECIMAL(12,2) NOT NULL,
  total DECIMAL(12,2) NOT NULL,
  notas VARCHAR(500) NOT NULL DEFAULT '',
  estado CHAR(10) NOT NULL DEFAULT 'guardada',              -- guardada | enviada | vendida | cancelada
  motivo_cancelacion VARCHAR(200) NOT NULL DEFAULT '',
  actualizada DATETIME NOT NULL,
  KEY (registra), KEY (cliente_clave), KEY (fecha)
);
CREATE TABLE IF NOT EXISTS sn_cotizacion_detalle (
  cotizacion_id INT NOT NULL,
  linea SMALLINT NOT NULL,
  almcve CHAR(7) NOT NULL,
  descripcion VARCHAR(70) NOT NULL,
  cantidad INT NOT NULL,
  precio_lista DECIMAL(11,2) NOT NULL,
  descuento DECIMAL(6,2) NOT NULL,
  promocion DECIMAL(6,2) NOT NULL,
  nc DECIMAL(6,2) NOT NULL,
  precio_venta DECIMAL(11,2) NOT NULL,   -- unitario sin IVA
  iva DECIMAL(11,2) NOT NULL,            -- unitario
  precio_neto DECIMAL(11,2) NOT NULL,    -- unitario con IVA
  importe DECIMAL(12,2) NOT NULL,        -- neto x cantidad
  PRIMARY KEY (cotizacion_id, linea)
);

-- Login, sesiones y columnas de cotizador fase 2: las crea `npm run migrar`
-- (server/scripts/migrar.js), de forma idempotente.

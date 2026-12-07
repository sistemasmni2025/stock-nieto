"""Convierte el "Catalogo de Servicios" (Excel) a server/data/servicios.json.

Uso: python server/scripts/servicios-desde-excel.py "ruta/Catalogo de Servicios.xlsx"
Hojas: "Servicios" (clave, descripción, tipo L/M y un precio sin IVA por sucursal),
"Paquetes Serv" (precio por sucursal) y "Paquetes Zona A" (qué incluye cada paquete).
Precio 0 en una sucursal = no se ofrece ahí; 0 en todas = precio abierto (lo captura el asesor).
"""
import json, os, sys
import openpyxl

# Columnas del Excel que no coinciden con la abreviación de la sucursal en la app.
ALIAS = {'IRAC': 'IRC', 'LVI': 'VIGA'}

wb = openpyxl.load_workbook(sys.argv[1], data_only=True)

def precios(fila, cab, desde):
    return {ALIAS.get(c, c): round(float(v or 0), 2) for c, v in zip(cab[desde:], fila[desde:]) if c}

def leer(hoja, desde, tipo):
    filas = list(wb[hoja].iter_rows(values_only=True))
    cab = [str(c).strip() if c else None for c in filas[1]]
    for f in filas[2:]:
        if not f[0]:
            continue
        s = {'clave': str(f[0]).strip(), 'descripcion': str(f[1]).strip(), 'tipo': tipo, 'precios': precios(f, cab, desde)}
        if tipo == 'servicio':
            s['area'] = {'L': 'Llantas', 'M': 'Mecánica'}.get(str(f[2]).strip(), '')
        yield s

servicios = list(leer('Servicios', 3, 'servicio')) + list(leer('Paquetes Serv', 2, 'paquete'))

# Qué incluye cada paquete (las cantidades son las mismas en las tres zonas).
incluye, actual = {}, None
for f in wb['Paquetes Zona A'].iter_rows(values_only=True):
    if f[0]:
        actual = str(f[0]).strip(); incluye[actual] = []
    elif actual and f[1] and f[1] != 'Servicios':
        incluye[actual].append({'clave': str(f[1]).strip(), 'descripcion': str(f[2]).strip(), 'cantidad': int(f[3] or 1)})
for s in servicios:
    if s['tipo'] == 'paquete':
        s['incluye'] = incluye.get(s['clave'], [])

destino = os.path.join(os.path.dirname(__file__), '..', 'data', 'servicios.json')
with open(destino, 'w', encoding='utf-8') as fh:
    json.dump({'origen': os.path.basename(sys.argv[1]), 'servicios': servicios}, fh, ensure_ascii=False, indent=1)
print(len(servicios), 'servicios y paquetes ->', os.path.normpath(destino))

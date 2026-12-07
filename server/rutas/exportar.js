const express = require('express');
const { leer } = require('../db');
const cache = require('../cache');
const { todosLosArticulos } = require('../articulos');
const { sucursales, CATEGORIAS } = require('../catalogos');
const { generarExcel } = require('../exportar');
const { limitar } = require('../limite');

const limiteExport = limitar({ max: 20, ventanaMin: 10, mensaje: 'Demasiadas exportaciones. Espera unos minutos.' });
let enCurso = 0;
const MAX_SIMULTANEOS = 2;   // cada export lee hasta 50 mil artículos de la base de producción

// Descripciones de clase y marca que usa ExportarTodoExcel (catalogoclase / catalogomarca).
const descripciones = () => cache.recordar('excelDesc', 600, async () => {
  const [cl, ma] = await Promise.all([
    leer('SELECT TRIM(CatalogoClaseNombre) AS k, TRIM(CatalogoClaseDescripcion) AS d FROM catalogoclase'),
    leer('SELECT TRIM(CatalogoMarcaNombre) AS k, TRIM(CatalogoMarcaDescripcion) AS d FROM catalogomarca'),
  ]);
  const m = (f) => Object.fromEntries(f.map(x => [x.k, x.d]));
  return { clases: m(cl), marcas: m(ma) };
});

module.exports = ({ fallo }) => {
  const r = express.Router();
  r.get('/export.xlsx', limiteExport, async (req, res) => {
    if (enCurso >= MAX_SIMULTANEOS) return res.status(429).json({ error: 'Hay otra exportación en curso. Intenta en un momento.' });
    enCurso++;
    try {
      const todo = req.query.alcance === 'todo';
      // Como ExportarTodoExcel: "Exportar Todo" lleva todo almcat sin filtros, y
      // "Exportar Pantalla" los filtros de la búsqueda pero no el de existencia
      // (el procedure lo recibe y no lo usa). En ambos entran los inactivos.
      const params = todo
        ? { categ: req.query.categ, cred: req.query.cred, conExistencia: 'false', renovado: 'true' }
        : { ...req.query, conExistencia: 'false' };
      const [arts, suc, desc] = await Promise.all([
        todosLosArticulos(params, { excel: true, inactivos: true }), sucursales(), descripciones(),
      ]);
      const categ = parseInt(req.query.categ, 10) || 1;
      const cat = CATEGORIAS.find(c => c.id === categ);
      const cred = parseInt(req.query.cred, 10) || 0;
      const buf = await generarExcel(arts, suc, {
        categoria: cat ? cat.nombre : 'Piso', categ, credito: cred ? `${cred} días` : 'Contado',
        alcance: todo ? 'todo' : 'busqueda', clases: desc.clases, marcas: desc.marcas,
      });
      const fecha = new Date().toISOString().slice(0, 10);
      res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.set('Content-Disposition', `attachment; filename="existencias-${todo ? 'todo' : 'busqueda'}-${fecha}.xlsx"`);
      res.send(Buffer.from(buf));
    } catch (e) { fallo(res, e, 'export'); }
    finally { enCurso--; }
  });
  return r;
};

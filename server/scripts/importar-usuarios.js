// Uso: node server/scripts/importar-usuarios.js C:\Users\SISTEMAS\Downloads\usuarios_app.json
const fs = require('fs');
const db = require('../db');
const { migrar } = require('./migrar');
const { importar } = require('../auth/importar');

(async () => {
  const archivo = process.argv[2];
  if (!archivo) throw new Error('Indica la ruta del JSON exportado de la app');
  await migrar({ log: () => {} });
  const lista = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  console.log(await importar(lista, { adminId: 0 }));
  await db.cerrar();
})().catch(async e => { console.error(e.message); await db.cerrar(); process.exit(1); });

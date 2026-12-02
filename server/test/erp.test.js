const { test } = require('node:test');
const assert = require('node:assert');
const erp = require('../erp');

const XML_A = '<x><Sdtasesorpiso><SDTasesorpiso.Item><apisocve>19</apisocve><apisonom>JUAN CAMPANUR SANCHEZ</apisonom></SDTasesorpiso.Item>' +
  '<SDTasesorpiso.Item><apisocve>28</apisocve><apisonom>CHRISTIAN TOVAR RAMIREZ</apisonom></SDTasesorpiso.Item></Sdtasesorpiso></x>';
const XML_C = '<x><SDTClientesOS.Item><clicve>28290</clicve><clinom>SAGARPA</clinom><clirazons>SAGARPA</clirazons><clirfc>SAG010711M59</clirfc>' +
  '<Categoria>        21 LICITACIONES NIVEL2</Categoria><DiasCredito>30</DiasCredito><climail>a@b.mx</climail><CliTel>461</CliTel><AgeNom>X</AgeNom></SDTClientesOS.Item></x>';
const XML_V = '<x><sdtplacasos.Item><autplac>GMT6637</autplac><autmarca>VW</autmarca><autmod>POINTER</autmod><autanio>2004</autanio><autcolor>BLANCO</autcolor></sdtplacasos.Item>' +
  '<sdtplacasos.Item><autplac>GMT6637 </autplac><autmarca>VW</autmarca><autmod>POINTER</autmod><autanio>2004</autanio><autcolor>BLANCO</autcolor></sdtplacasos.Item>' +
  '<sdtplacasos.Item><autplac>SE</autplac><autmarca>LLEVA</autmarca><autmod>LLANTAS</autmod><autanio>0</autanio><autcolor>SUELTAS</autcolor></sdtplacasos.Item></x>';

test('solo Tp A, C y V salen al ERP', () => {
  assert.deepStrictEqual(erp.TP_PERMITIDOS, ['A', 'C', 'V']);
  for (const tp of ['P', 'N', 'X', '', 'a']) assert.throws(() => erp.sobreClientesOS({ tp }), /no permitido/);
  assert.match(erp.sobreClientesOS({ tp: 'C', criterio: 'SAG<' }), /<Criterio>SAG&lt;<\/Criterio>/);
});

test('aoventa, awsoservicio y awspv siguen prohibidos', () => {
  for (const s of ['aoventa', 'awsoservicio', 'awspv']) assert.throws(() => erp.urlDe(3, s), /no permitido/);
});

test('parsea asesores de piso', () => {
  assert.deepStrictEqual(erp.parsearAsesores(XML_A), [{ clave: 19, nombre: 'JUAN CAMPANUR SANCHEZ' }, { clave: 28, nombre: 'CHRISTIAN TOVAR RAMIREZ' }]);
});

test('parsea clientes y toma la categoría del texto', () => {
  const [c] = erp.parsearClientes(XML_C);
  assert.strictEqual(c.clave, 28290);
  assert.strictEqual(c.categoria, 21);
  assert.strictEqual(c.diasCredito, 30);
  assert.strictEqual(c.email, 'a@b.mx');
  assert.strictEqual(erp.categoriaDeTexto('         1 PISO'), 1);
  assert.strictEqual(erp.categoriaDeTexto(''), 1);
});

test('vehículos sin repetidos ni basura', () => {
  assert.deepStrictEqual(erp.parsearVehiculos(XML_V), [{ placas: 'GMT6637', marca: 'VW', modelo: 'POINTER', anio: 2004, color: 'BLANCO', serie: '' }]);
});

test('sin respaldo no cae a Celaya cuando la sucursal no tiene el servicio', (t) => {
  let con16;
  try { con16 = erp.urlDe(16, 'acategoriacliente'); } catch { return t.skip('sin ws-hosts.json'); }
  if (!con16) return t.skip('la sucursal 16 sí tiene servicio o no hay respaldo configurado');
  assert.strictEqual(erp.urlDe(16, 'acategoriacliente', { sinRespaldo: true }), null);   // la sucursal 16 solo tiene awspv
  assert.strictEqual(erp.urlDe(3, 'acategoriacliente', { sinRespaldo: true }), erp.urlDe(3, 'acategoriacliente'));   // la propia se respeta
});

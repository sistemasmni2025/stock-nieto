/**
 * Importe con letra, formato usual en México:
 *   12483.73 → "DOCE MIL CUATROCIENTOS OCHENTA Y TRES PESOS 73/100 M.N."
 */
const UNIDADES = ['', 'UN', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE', 'DIEZ', 'ONCE', 'DOCE', 'TRECE',
  'CATORCE', 'QUINCE', 'DIECISÉIS', 'DIECISIETE', 'DIECIOCHO', 'DIECINUEVE', 'VEINTE', 'VEINTIÚN', 'VEINTIDÓS', 'VEINTITRÉS',
  'VEINTICUATRO', 'VEINTICINCO', 'VEINTISÉIS', 'VEINTISIETE', 'VEINTIOCHO', 'VEINTINUEVE'];
const DECENAS = ['', '', '', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
const CENTENAS = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];

function menorAMil(n) {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100), r = n % 100;
  let t = CENTENAS[c];
  if (r) {
    const d = r < 30 ? UNIDADES[r] : DECENAS[Math.floor(r / 10)] + (r % 10 ? ' Y ' + UNIDADES[r % 10] : '');
    t = (t ? t + ' ' : '') + d;
  }
  return t;
}

function enteroALetras(n) {
  if (n === 0) return 'CERO';
  const millones = Math.floor(n / 1e6), miles = Math.floor((n % 1e6) / 1000), resto = n % 1000;
  const partes = [];
  if (millones) partes.push(millones === 1 ? 'UN MILLÓN' : `${enteroALetras(millones)} MILLONES`);
  if (miles) partes.push(miles === 1 ? 'MIL' : `${menorAMil(miles)} MIL`);
  if (resto) partes.push(menorAMil(resto));
  return partes.join(' ');
}

function importeConLetra(importe) {
  const centavos = Math.round((Number(importe) || 0) * 100);
  const pesos = Math.floor(centavos / 100), cts = centavos % 100;
  let texto = enteroALetras(pesos);
  // "UN MILLÓN DE PESOS", "DOS MILLONES DE PESOS" cuando no hay miles ni unidades.
  if (pesos >= 1e6 && pesos % 1e6 === 0) texto += ' DE';
  return `${texto} ${pesos === 1 ? 'PESO' : 'PESOS'} ${String(cts).padStart(2, '0')}/100 M.N.`;
}

module.exports = { importeConLetra };

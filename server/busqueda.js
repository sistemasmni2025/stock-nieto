/**
 * Interpreta el texto de la barra de búsqueda.
 *
 * Si parece una medida (265 70 17, 265/70R17, 245/45ZR19, 295/80R22.5, R17,
 * 245 75) se filtra por ancho/serie/rin. Cualquier otra cosa se busca como
 * texto en descripción, clave y número de parte, igual que el LIKE %…% del
 * panel viejo (los % que escriba el usuario se respetan como comodines).
 */
const NUM = '(\\d{2,3}(?:\\.\\d{1,2})?)';
const RIN = '(\\d{2}(?:\\.\\d)?)';

const PATRONES = [
  // 265/70R17 · 265/70 R17 · 245/45ZR19 · 265 70 17 · 265/70/17
  [new RegExp(`^${NUM}\\s*[/\\s-]\\s*(\\d{2})\\s*(?:z?r\\s*|/|\\s+)${RIN}$`, 'i'), (m) => ({ ancho: m[1], serie: m[2], rin: m[3] })],
  // 11R22.5 (camión, sin serie)
  [new RegExp(`^${NUM}\\s*r\\s*${RIN}$`, 'i'), (m) => ({ ancho: m[1], rin: m[2] })],
  // 245 75 · 245/75
  [new RegExp(`^${NUM}\\s*[/\\s]\\s*(\\d{2})$`, 'i'), (m) => ({ ancho: m[1], serie: m[2] })],
  // R17 · rin 17 · rin 22.5
  [new RegExp(`^(?:rin\\s*|r)${RIN}$`, 'i'), (m) => ({ rin: m[1] })],
];

function interpretar(q) {
  const t = String(q || '').trim().replace(/\s+/g, ' ');
  if (!t) return {};
  for (const [re, armar] of PATRONES) {
    const m = t.match(re);
    if (m) return armar(m);
  }
  const texto = t.replace(/^%+|%+$/g, '');
  return texto ? { texto } : {};
}

module.exports = { interpretar };

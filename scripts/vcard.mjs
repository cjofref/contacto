// Arma el vCard 3.0 de una tarjeta de data/cards.json.
// El orden de las líneas replica contacto.vcf de la raíz; PHOTO va justo después de FN (BUG-0001).

// Datos de empresa por defecto (MonitorOne); las tarjetas de otra empresa pasan los suyos.
const MONITORONE = { org: 'MonitorOne', url: 'https://www.monitorone.com' };

// Escapa un valor de texto: primero la barra, luego `,` `;` y los saltos (RFC 2426 §4).
export function esc(valor) {
  return String(valor)
    .replace(/\\/g, '\\\\')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
    .replace(/\r\n|\r|\n/g, '\\n');
}

// Pliega una línea lógica a 75 octetos por línea física sin partir caracteres multibyte.
// Las continuaciones llevan un espacio inicial, así que caben 74 octetos de datos.
export function plegar(linea) {
  const fisicas = [];
  let actual = '';
  let octetos = 0;
  let limite = 75;
  for (const caracter of linea) {
    const n = Buffer.byteLength(caracter, 'utf8');
    if (octetos + n > limite) {
      fisicas.push(actual);
      actual = ' ';
      octetos = 1;
      limite = 75;
    }
    actual += caracter;
    octetos += n;
  }
  fisicas.push(actual);
  return fisicas;
}

export function buildVcard(card, fotoJpeg, { org, url } = MONITORONE) {
  const logicas = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N;CHARSET=UTF-8:${esc(card.lastName)};${esc(card.firstName)};;;`,
    `FN;CHARSET=UTF-8:${esc(`${card.firstName} ${card.lastName}`)}`,
    `PHOTO;ENCODING=b;TYPE=JPEG:${Buffer.from(fotoJpeg).toString('base64')}`,
    `ORG;CHARSET=UTF-8:${esc(org)}`,
    `TITLE;CHARSET=UTF-8:${esc(card.role.en)}`,
    `TEL;TYPE=CELL:${card.phone}`,
    `EMAIL;TYPE=WORK:${card.email}`,
    `URL:${url}`,
  ];
  if (card.wechat) {
    logicas.push(`item1.URL:weixin://dl/chat?${card.wechat}`, 'item1.X-ABLabel:WeChat');
  }
  if (card.linkedin) {
    logicas.push(
      `X-SOCIALPROFILE;TYPE=linkedin;X-USER=${card.linkedin}:https://www.linkedin.com/in/${card.linkedin}`,
    );
  }
  logicas.push('ADR;CHARSET=UTF-8:;;;Santiago;;;Chile', 'END:VCARD');
  return logicas.flatMap(plegar).join('\r\n') + '\r\n';
}

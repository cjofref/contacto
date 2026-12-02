import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildVcard } from '../scripts/vcard.mjs';
import { validar } from '../scripts/validate-vcard.mjs';

const foto = readFileSync(new URL('../assets/vcard-photo.jpg', import.meta.url));
const golden = readFileSync(new URL('./fixtures/golden/contacto.vcf', import.meta.url));
const db = JSON.parse(readFileSync(new URL('../data/cards.json', import.meta.url), 'utf8'));

const base = {
  firstName: 'Ana',
  lastName: 'Pérez',
  role: { en: 'Engineer' },
  phone: '+56912345678',
  email: 'ana@monitorone.com',
};

const construir = (extra = {}) => Buffer.from(buildVcard({ ...base, ...extra }, foto));
const desplegar = (texto) => texto.replace(/\r\n /g, '');

test('la tarjeta raíz sale byte a byte igual a contacto.vcf (H4)', () => {
  const cristobal = db.cards.find((c) => c.root);
  assert.ok(Buffer.from(buildVcard(cristobal, foto)).equals(golden));
});

test('sin WeChat no hay item1; con WeChat sí', () => {
  assert.doesNotMatch(construir().toString(), /item1/);
  const con = construir({ wechat: 'ana_wechat1' }).toString();
  assert.match(con, /item1\.URL:weixin:\/\/dl\/chat\?ana_wechat1\r\n/);
  assert.match(con, /item1\.X-ABLabel:WeChat\r\n/);
});

test('sin LinkedIn no hay X-SOCIALPROFILE', () => {
  assert.doesNotMatch(construir().toString(), /X-SOCIALPROFILE/);
});

test("un nombre con O'Brien; Jr. se escapa y el vCard valida", () => {
  const buf = construir({ firstName: "O'Brien; Jr.", lastName: 'Ruiz, Díaz\\X' });
  const texto = buf.toString();
  assert.match(texto, /^N;CHARSET=UTF-8:Ruiz\\, Díaz\\\\X;O'Brien\\; Jr\.;;;\r$/m);
  assert.deepEqual(validar(buf), []);
});

test('un salto de línea en el nombre se escapa como \\n', () => {
  const texto = construir({ firstName: 'A\nB' }).toString();
  assert.match(texto, /^FN;CHARSET=UTF-8:A\\nB Pérez\r$/m);
});

test('PHOTO es TYPE=JPEG, va tras FN y antes de ADR (BUG-0001)', () => {
  const texto = construir().toString();
  const i = (re) => texto.search(re);
  assert.match(texto, /^PHOTO;ENCODING=b;TYPE=JPEG:/m);
  assert.ok(i(/^FN/m) < i(/^PHOTO/m));
  assert.ok(i(/^PHOTO/m) < i(/^ADR/m));
});

test('ninguna línea supera 75 octetos y se pliega sin partir caracteres', () => {
  const largo = 'Ñandú Ünîcödé 总经理 '.repeat(8).trim();
  const buf = construir({ firstName: largo, lastName: '陈小明' + 'é'.repeat(40), role: { en: largo } });
  const texto = buf.toString();
  const fisicas = texto.split('\r\n').filter((l) => l !== '');
  for (const linea of fisicas) {
    assert.ok(Buffer.byteLength(linea, 'utf8') <= 75, `línea de ${Buffer.byteLength(linea)} octetos`);
  }
  // Cada línea física es UTF-8 válido: decodificar y recodificar no cambia los bytes.
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (const linea of fisicas) {
    const b = Buffer.from(linea, 'utf8');
    assert.equal(decoder.decode(b), linea);
  }
  // Al desplegar se recupera el valor completo.
  const logico = desplegar(texto);
  assert.ok(logico.includes(`FN;CHARSET=UTF-8:${largo} 陈小明${'é'.repeat(40)}\r\n`));
  assert.ok(logico.includes(`TITLE;CHARSET=UTF-8:${largo}\r\n`));
  assert.deepEqual(validar(buf), []);
});

test('el vCard usa solo CRLF', () => {
  assert.doesNotMatch(construir().toString(), /(^|[^\r])\n/);
});

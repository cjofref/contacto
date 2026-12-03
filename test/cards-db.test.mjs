import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDb, saveDb, validateDb, newSlug, RESERVADAS } from '../scripts/cards-db.mjs';

const raiz = fileURLToPath(new URL('..', import.meta.url));

// Datos sintéticos: nunca la base real.
const tarjeta = (extra = {}) => ({
  slug: 'a1b2c3d4e5',
  active: true,
  root: true,
  firstName: 'Ana',
  lastName: 'Prueba',
  role: { en: 'Engineer', es: 'Ingeniera' },
  phone: '+56900000001',
  email: 'ana@ejemplo.test',
  linkedin: 'ana-prueba',
  wechat: 'anaprueba1',
  ...extra,
});
const base = (...cards) => ({ version: 1, cards: cards.length ? cards : [tarjeta()] });
const tmp = () => mkdtempSync(join(tmpdir(), 'cards-db-'));
// saveDb escribe en <ruta>.<pid>.tmp; aquí corre en este mismo proceso.
const tmpDe = (ruta) => `${ruta}.${process.pid}.tmp`;

// Comprueba que haya al menos un error y que alguno nombre el campo esperado.
function fallaEn(db, campo) {
  const errores = validateDb(db);
  assert.ok(errores.length > 0, `se esperaba un error en ${campo}`);
  assert.ok(errores.some((e) => e.includes(campo)), `ningún error nombra ${campo}: ${errores.join(' | ')}`);
}

test('una base mínima válida no tiene errores', () => {
  assert.deepEqual(validateDb(base()), []);
});

test('data/cards.json versionada es válida (solo lectura)', () => {
  assert.deepEqual(validateDb(loadDb(join(raiz, 'data/cards.json'))), []);
});

test('newSlug genera 10 caracteres [a-z0-9] únicos y fuera de las carpetas reservadas', () => {
  const vistos = new Set();
  for (let i = 0; i < 500; i++) {
    const slug = newSlug(vistos);
    assert.match(slug, /^[a-z0-9]{10}$/);
    assert.ok(!vistos.has(slug), `slug repetido: ${slug}`);
    assert.ok(!RESERVADAS.has(slug));
    vistos.add(slug);
  }
});

test('teléfono sin + falla nombrando phone', () => fallaEn(base(tarjeta({ phone: '56900000001' })), 'phone'));
test('email sin @ falla nombrando email', () => fallaEn(base(tarjeta({ email: 'ana.ejemplo.test' })), 'email'));
test('WeChat inválido falla nombrando wechat', () => fallaEn(base(tarjeta({ wechat: '1abc' })), 'wechat'));
test('LinkedIn inválido falla nombrando linkedin', () => fallaEn(base(tarjeta({ linkedin: 'a b' })), 'linkedin'));
test('LinkedIn con acento codificado (%C3%B3) es válido; un % suelto no', () => {
  assert.deepEqual(validateDb(base(tarjeta({ linkedin: 'ana-ossand%C3%B3n-8300a615' }))), []);
  fallaEn(base(tarjeta({ linkedin: 'ana-%zz-1' })), 'linkedin');
});
test('rol sin en falla nombrando role.en', () => fallaEn(base(tarjeta({ role: { es: 'Ingeniera' } })), 'role.en'));
test('rol en idioma no admitido falla', () => fallaEn(base(tarjeta({ role: { en: 'X', de: 'Y' } })), 'role.de'));
test('roleInline en idioma no admitido falla', () => fallaEn(base(tarjeta({ roleInline: { it: 'x' } })), 'roleInline.it'));
test('firstName vacío falla', () => fallaEn(base(tarjeta({ firstName: ' ' })), 'firstName'));
test('campo desconocido falla', () => fallaEn(base(tarjeta({ apodo: 'x' })), 'apodo'));
test('slug con formato inválido falla', () => fallaEn(base(tarjeta({ slug: 'ABC' })), 'slug'));
test('active no booleano falla', () => fallaEn(base(tarjeta({ active: 'si' })), 'active'));
test('clave desconocida en el nivel superior falla (saveDb la perdería)', () => {
  fallaEn({ ...base(), notas: 'x' }, 'notas: campo desconocido');
});

test('slug repetido falla', () => {
  fallaEn(base(tarjeta(), tarjeta({ root: false })), 'repetido');
});

test('dos tarjetas root fallan nombrando root', () => {
  fallaEn(base(tarjeta(), tarjeta({ slug: 'z9y8x7w6v5' })), 'root');
});

test('ninguna tarjeta root falla', () => fallaEn(base(tarjeta({ root: false })), 'root'));
test('la tarjeta raíz inactiva falla', () => fallaEn(base(tarjeta({ active: false })), 'active'));

for (const email of ['a"b@ejemplo.test', 'a<b@ejemplo.test', 'ana@ejemplo.test\nBcc: x@y.z',
  'x?subject=y@ejemplo.test', 'a%0Ab@ejemplo.test', 'a#b@ejemplo.test']) {
  test(`email ${JSON.stringify(email)} falla`, () => fallaEn(base(tarjeta({ email })), 'email'));
}

test('un nombre con carácter de control falla nombrando el campo', () => {
  fallaEn(base(tarjeta({ lastName: 'Prue\x07ba' })), 'lastName');
  fallaEn(base(tarjeta({ role: { en: 'Eng\tineer' } })), 'role.en');
  for (const control of ['\x7F', '\x85', '\x9F', '\u2028', '\u2029']) {
    fallaEn(base(tarjeta({ firstName: `A${control}na` })), 'firstName');
  }
});

test('caracteres de HTML en el nombre se admiten (se escapan al generar)', () => {
  assert.deepEqual(validateDb(base(tarjeta({ firstName: 'Ana <"&>' }))), []);
});

test('saveDb guarda con 2 espacios, salto final y claves en orden fijo', () => {
  const ruta = join(tmp(), 'cards.json');
  const desordenada = { wechat: 'anaprueba1', email: 'ana@ejemplo.test', role: { es: 'Ingeniera', en: 'Engineer' }, ...tarjeta() };
  saveDb(ruta, { cards: [desordenada], version: 1 });
  const texto = readFileSync(ruta, 'utf8');
  assert.ok(texto.endsWith('}\n'));
  assert.ok(texto.startsWith('{\n  "version": 1,\n  "cards": [\n    {\n      "slug"'));
  const card = JSON.parse(texto).cards[0];
  assert.deepEqual(Object.keys(card), ['slug', 'active', 'root', 'firstName', 'lastName', 'role', 'phone', 'email', 'linkedin', 'wechat']);
  assert.deepEqual(Object.keys(card.role), ['en', 'es']);
  assert.deepEqual(readdirSync(dirname(ruta)), ['cards.json'], 'no debe quedar el .tmp');
});

test('saveDb no escribe una base inválida', () => {
  const ruta = join(tmp(), 'cards.json');
  saveDb(ruta, base());
  const antes = readFileSync(ruta, 'utf8');
  assert.throws(() => saveDb(ruta, base(tarjeta({ phone: 'x' }))), /phone/);
  assert.equal(readFileSync(ruta, 'utf8'), antes);
});

test('un guardado interrumpido no deja la base a medias', () => {
  const dir = tmp();
  const ruta = join(dir, 'cards.json');
  saveDb(ruta, base());
  const antes = readFileSync(ruta, 'utf8');

  // Caída a mitad de escritura: queda un .tmp truncado; la base sigue íntegra y cargable.
  writeFileSync(tmpDe(ruta), '{"version": 1, "cards": [{"slug"');
  assert.equal(readFileSync(ruta, 'utf8'), antes);
  assert.deepEqual(validateDb(loadDb(ruta)), []);

  // La escritura del .tmp falla (aquí es un directorio): el archivo anterior no se toca.
  const ruta2 = join(dir, 'otra.json');
  saveDb(ruta2, base());
  const antes2 = readFileSync(ruta2, 'utf8');
  mkdirSync(tmpDe(ruta2));
  assert.throws(() => saveDb(ruta2, base(tarjeta({ firstName: 'Beatriz' }))));
  assert.equal(readFileSync(ruta2, 'utf8'), antes2);

  // El siguiente guardado reemplaza el .tmp viejo y termina bien.
  saveDb(ruta, base(tarjeta({ firstName: 'Beatriz' })));
  assert.equal(loadDb(ruta).cards[0].firstName, 'Beatriz');
  assert.ok(!existsSync(tmpDe(ruta)));
});

test('si el rename falla, saveDb borra su .tmp y no toca el destino', () => {
  const dir = tmp();
  const ruta = join(dir, 'cards.json');
  mkdirSync(ruta); // el destino es un directorio: el rename falla después de escribir el .tmp
  assert.throws(() => saveDb(ruta, base()));
  assert.ok(!existsSync(tmpDe(ruta)), 'no debe quedar el .tmp');
  assert.deepEqual(readdirSync(ruta), []);
});

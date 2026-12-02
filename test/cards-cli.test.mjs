import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const SITE = JSON.parse(readFileSync(join(raiz, 'i18n/strings.json'), 'utf8')).site;
const RAIZ_SLUG = 'r00t000001';

// Base temporal sintética con una tarjeta raíz; nunca data/cards.json.
function baseTemporal() {
  const ruta = join(mkdtempSync(join(tmpdir(), 'cards-cli-')), 'cards.json');
  const db = {
    version: 1,
    cards: [{
      slug: RAIZ_SLUG, active: true, root: true, firstName: 'Raíz', lastName: 'Prueba',
      role: { en: 'Manager' }, phone: '+56900000001', email: 'raiz@ejemplo.test',
    }],
  };
  writeFileSync(ruta, `${JSON.stringify(db, null, 2)}\n`);
  return ruta;
}

const cli = (ruta, ...args) =>
  spawnSync(process.execPath, ['scripts/cards.mjs', ...args, '--db', ruta], { cwd: raiz, encoding: 'utf8' });
const leer = (ruta) => JSON.parse(readFileSync(ruta, 'utf8'));
const ALTA = ['--first-name', 'Beto', '--last-name', 'Sintético', '--role-en', 'Engineer',
  '--phone', '+56900000002', '--email', 'beto@ejemplo.test', '--linkedin', 'beto-sint'];

// La orden falla con código 1, nombra el campo y no modifica la base.
function fallaSinTocar(ruta, campo, ...args) {
  const antes = readFileSync(ruta, 'utf8');
  const r = cli(ruta, ...args);
  assert.equal(r.status, 1, `se esperaba código 1: ${r.stdout}`);
  assert.match(r.stderr, new RegExp(campo.replace('.', '\\.')));
  assert.equal(readFileSync(ruta, 'utf8'), antes, 'la base no debe cambiar');
}

function alta(ruta, ...extra) {
  const r = cli(ruta, 'add', ...ALTA, ...extra);
  assert.equal(r.status, 0, r.stderr);
  return leer(ruta).cards.at(-1);
}

test('add crea una tarjeta activa con slug nuevo y url imprime …/<slug>/', () => {
  const ruta = baseTemporal();
  const card = alta(ruta);
  assert.match(card.slug, /^[a-z0-9]{10}$/);
  assert.equal(card.active, true);
  assert.equal(card.root, undefined);
  assert.deepEqual(card.role, { en: 'Engineer' });
  const r = cli(ruta, 'url', card.slug);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), `${SITE}${card.slug}/`);
});

test('url de la tarjeta raíz imprime la URL del sitio (la ya grabada)', () => {
  const r = cli(baseTemporal(), 'url', RAIZ_SLUG);
  assert.equal(r.stdout.trim(), SITE);
});

test('list y validate funcionan sobre la base', () => {
  const ruta = baseTemporal();
  alta(ruta);
  const l = cli(ruta, 'list');
  assert.equal(l.status, 0, l.stderr);
  assert.match(l.stdout, /Beto Sintético · Engineer/);
  assert.equal(cli(ruta, 'validate').status, 0);
});

test('validate falla y nombra el campo si la base se editó mal a mano', () => {
  const ruta = baseTemporal();
  const db = leer(ruta);
  db.cards[0].phone = '900000001';
  writeFileSync(ruta, JSON.stringify(db));
  fallaSinTocar(ruta, 'phone', 'validate');
});

for (const [campo, i, valor] of [
  ['phone', ALTA.indexOf('--phone') + 1, '56900000002'],
  ['email', ALTA.indexOf('--email') + 1, 'beto.ejemplo.test'],
  ['email', ALTA.indexOf('--email') + 1, 'be"to@ejemplo.test'],
  ['email', ALTA.indexOf('--email') + 1, 'be<to@ejemplo.test'],
  ['email', ALTA.indexOf('--email') + 1, 'beto@ejemplo.test\nBcc: x@y.z'],
  ['firstName', ALTA.indexOf('--first-name') + 1, 'Be\x01to'],
]) {
  test(`add con ${campo} = ${JSON.stringify(valor)} falla sin tocar la base`, () => {
    const args = [...ALTA];
    args[i] = valor;
    fallaSinTocar(baseTemporal(), campo, 'add', ...args);
  });
}

test('add con WeChat inválido falla nombrando wechat', () => {
  fallaSinTocar(baseTemporal(), 'wechat', 'add', ...ALTA, '--wechat', '9nueve');
});

test('add sin rol en inglés falla nombrando role', () => {
  const sinRol = ALTA.filter((_, i) => i !== ALTA.indexOf('--role-en') && i !== ALTA.indexOf('--role-en') + 1);
  fallaSinTocar(baseTemporal(), 'role', 'add', ...sinRol, '--role-es', 'Ingeniero');
});

test('disable y enable cambian solo active', () => {
  const ruta = baseTemporal();
  const card = alta(ruta, '--role-es', 'Ingeniero');
  assert.equal(cli(ruta, 'disable', card.slug).status, 0);
  assert.deepEqual(leer(ruta).cards.at(-1), { ...card, active: false });
  assert.equal(cli(ruta, 'enable', card.slug).status, 0);
  assert.deepEqual(leer(ruta).cards.at(-1), card);
  assert.equal(leer(ruta).cards.length, 2, 'nunca se borra un registro');
});

test('disable de la tarjeta raíz falla nombrando active', () => {
  fallaSinTocar(baseTemporal(), 'active', 'disable', RAIZ_SLUG);
});

test('edit cambia campos, borra opcionales con valor vacío y conserva el slug', () => {
  const ruta = baseTemporal();
  const card = alta(ruta, '--wechat', 'betosint1');
  const r = cli(ruta, 'edit', card.slug, '--role-fr', 'Ingénieur', '--wechat', '', '--role-inline-fr', 'ingénieur');
  assert.equal(r.status, 0, r.stderr);
  const editada = leer(ruta).cards.at(-1);
  assert.equal(editada.slug, card.slug);
  assert.deepEqual(editada.role, { en: 'Engineer', fr: 'Ingénieur' });
  assert.deepEqual(editada.roleInline, { fr: 'ingénieur' });
  assert.equal(editada.wechat, undefined);
});

test('edit no permite cambiar el slug', () => {
  const ruta = baseTemporal();
  const card = alta(ruta);
  fallaSinTocar(ruta, 'slug', 'edit', card.slug, '--slug', 'zzzzzzzzzz');
});

test('edit no permite borrar un campo obligatorio', () => {
  fallaSinTocar(baseTemporal(), 'phone', 'edit', RAIZ_SLUG, '--phone', '');
});

test('edit con datos inválidos falla sin tocar la base', () => {
  fallaSinTocar(baseTemporal(), 'linkedin', 'edit', RAIZ_SLUG, '--linkedin', 'x y');
});

test('edit, disable y url de un slug inexistente fallan nombrando slug', () => {
  const ruta = baseTemporal();
  for (const comando of ['edit', 'disable', 'enable', 'url']) fallaSinTocar(ruta, 'slug', comando, 'noexiste01');
});

test('una base con forma inválida falla nombrando el campo, sin traza', () => {
  for (const [campo, contenido] of [
    ['cards: debe ser una lista', '{"version": 1, "cards": {}}'],
    ['cards[1]: debe ser un objeto', `{"version": 1, "cards": [{"slug": "${RAIZ_SLUG}"}, null]}`],
    ['base: JSON inválido', '{"version": 1, "cards": [{"slug"'],
  ]) {
    const ruta = baseTemporal();
    writeFileSync(ruta, contenido);
    for (const args of [['list'], ['add', ...ALTA], ['edit', RAIZ_SLUG, '--phone', '+56900000009'], ['disable', RAIZ_SLUG], ['url', RAIZ_SLUG]]) {
      fallaSinTocar(ruta, campo.replace(/[[\]]/g, '\\$&'), ...args);
      assert.doesNotMatch(cli(ruta, ...args).stderr, /TypeError|\n    at /);
    }
  }
});

test('list no se cae con una tarjeta sin role', () => {
  const ruta = baseTemporal();
  writeFileSync(ruta, `{"version": 1, "cards": [{"slug": "${RAIZ_SLUG}", "firstName": "A", "lastName": "B"}]}`);
  const r = cli(ruta, 'list');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /sin role\.en/);
});

test('una base inexistente falla nombrando la base', () => {
  const ruta = join(mkdtempSync(join(tmpdir(), 'cards-cli-')), 'no-existe.json');
  for (const comando of ['list', 'validate']) {
    const r = cli(ruta, comando);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /base: no existe/);
    assert.doesNotMatch(r.stderr, /\n    at /);
  }
});

test('comandos que no usan campos los rechazan en vez de ignorarlos', () => {
  const ruta = baseTemporal();
  fallaSinTocar(ruta, 'no recibe campos: --phone', 'disable', RAIZ_SLUG, '--phone', '+56900000009');
  fallaSinTocar(ruta, 'no recibe campos', 'enable', RAIZ_SLUG, '--email', 'x@y.zz');
  fallaSinTocar(ruta, 'no recibe campos', 'url', RAIZ_SLUG, '--role-en', 'X');
  fallaSinTocar(ruta, 'no recibe campos', 'list', '--first-name', 'X');
  fallaSinTocar(ruta, 'no recibe campos', 'validate', '--wechat', 'abcdef1');
  fallaSinTocar(ruta, 'argumentos de más', 'list', RAIZ_SLUG);
  fallaSinTocar(ruta, 'argumentos de más', 'validate', RAIZ_SLUG);
});

test('importar scripts/cards.mjs no ejecuta el CLI y expone urlDe y aplicarCampos', () => {
  const codigo = "const m = await import('./scripts/cards.mjs'); console.log(typeof m.urlDe, typeof m.aplicarCampos);";
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', codigo], { cwd: raiz, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), 'function function');
  assert.equal(r.stderr, '');
});

test('comando desconocido u opción desconocida salen con 1', () => {
  const ruta = baseTemporal();
  assert.equal(cli(ruta, 'borrar', RAIZ_SLUG).status, 1);
  assert.equal(cli(ruta, 'add', '--apodo', 'x').status, 1);
});

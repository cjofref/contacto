import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, cpSync, mkdirSync, symlinkSync, existsSync, readdirSync, rmSync, lstatSync, readlinkSync } from 'node:fs';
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

// Repo temporal con lo que build necesita: así build escribe y borra ahí, nunca en el repo real.
const ARCHIVOS_BUILD = [
  'scripts/cards.mjs', 'scripts/cards-db.mjs', 'scripts/build-pages.mjs', 'scripts/vcard.mjs',
  'templates/page.html', 'templates/inactive.html', 'i18n/strings.json', 'assets/vcard-photo.jpg',
];
const OTRA = 'otra000001';
function repoTemporal() {
  const dir = mkdtempSync(join(tmpdir(), 'cards-build-'));
  const repo = join(dir, 'repo');
  for (const f of ARCHIVOS_BUILD) cpSync(join(raiz, f), join(repo, f));
  const db = {
    version: 1,
    cards: [
      { slug: RAIZ_SLUG, active: true, root: true, firstName: 'Raíz', lastName: 'Prueba', role: { en: 'Manager' }, phone: '+56900000001', email: 'raiz@ejemplo.test' },
      { slug: OTRA, active: true, firstName: 'Otra', lastName: 'Persona', role: { en: 'Engineer' }, phone: '+56900000003', email: 'otra@ejemplo.test' },
    ],
  };
  mkdirSync(join(repo, 'data'));
  writeFileSync(join(repo, 'data/cards.json'), `${JSON.stringify(db, null, 2)}\n`);
  return { dir, repo };
}
const build = (repo, ...args) =>
  spawnSync(process.execPath, [join(repo, 'scripts/cards.mjs'), 'build', ...args], { cwd: repo, encoding: 'utf8' });
const manifiesto = (repo) => JSON.parse(readFileSync(join(repo, 'data/build-manifest.json'), 'utf8'));

test('build genera la raíz, cada <slug>/ y el manifiesto', () => {
  const { dir, repo } = repoTemporal();
  try {
    const r = build(repo);
    assert.equal(r.status, 0, r.stderr);
    for (const ruta of ['index.html', 'es/index.html', 'zh/index.html', 'contacto.vcf']) {
      assert.ok(existsSync(join(repo, ruta)), `falta ${ruta}`);
      for (const slug of [RAIZ_SLUG, OTRA]) assert.ok(existsSync(join(repo, slug, ruta)), `falta ${slug}/${ruta}`);
    }
    assert.deepEqual(manifiesto(repo).slugs, [OTRA, RAIZ_SLUG].sort());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build borra la carpeta de un slug del manifiesto que ya no está en la base', () => {
  const { dir, repo } = repoTemporal();
  try {
    assert.equal(build(repo).status, 0);
    const obsoleta = 'viej000001';
    mkdirSync(join(repo, obsoleta, 'es'), { recursive: true });
    writeFileSync(join(repo, obsoleta, 'index.html'), 'x');
    writeFileSync(join(repo, 'data/build-manifest.json'), JSON.stringify({ version: 1, slugs: [RAIZ_SLUG, OTRA, obsoleta] }));
    const r = build(repo);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(repo, obsoleta)), 'la carpeta obsoleta sigue');
    assert.ok(existsSync(join(repo, OTRA, 'index.html')), 'borró una carpeta vigente');
    assert.ok(!manifiesto(repo).slugs.includes(obsoleta));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build ignora nombres que no son slug y symlinks que apuntan fuera del repo', () => {
  const { dir, repo } = repoTemporal();
  try {
    const fuera = join(dir, 'fuera');
    mkdirSync(fuera);
    writeFileSync(join(fuera, 'dato.txt'), 'no borrar');
    const enlace = 'link000001';
    symlinkSync(fuera, join(repo, enlace));
    mkdirSync(join(repo, 'NoEsSlug'));
    writeFileSync(join(repo, 'NoEsSlug', 'a.txt'), 'x');
    mkdirSync(join(repo, 'data'), { recursive: true });
    writeFileSync(join(repo, 'data/build-manifest.json'), JSON.stringify({ version: 1, slugs: ['../fuera', 'NoEsSlug', enlace] }));
    const r = build(repo);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /ignorada \.\.\/fuera del manifiesto: no es un slug/);
    assert.match(r.stdout, /ignorada link000001 del manifiesto: es un symlink/);
    assert.equal(readFileSync(join(fuera, 'dato.txt'), 'utf8'), 'no borrar');
    assert.ok(existsSync(join(repo, enlace)), 'borró el symlink');
    assert.ok(existsSync(join(repo, 'NoEsSlug', 'a.txt')), 'borró una carpeta que no es slug');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('una tarjeta dada de baja queda solo con su index.html neutro en disco', () => {
  const { dir, repo } = repoTemporal();
  try {
    assert.equal(build(repo).status, 0);
    assert.ok(existsSync(join(repo, OTRA, 'contacto.vcf')));
    const db = join(repo, 'data/cards.json');
    assert.equal(cli(db, 'disable', OTRA).status, 0);
    const r = build(repo);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(readdirSync(join(repo, OTRA)), ['index.html']);
    const html = readFileSync(join(repo, OTRA, 'index.html'), 'utf8');
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(html, /Otra|Persona|56900000003|otra@ejemplo/);
    assert.deepEqual(manifiesto(repo).slugs, [OTRA, RAIZ_SLUG].sort(), 'la baja conserva su carpeta en el manifiesto');

    // El regreso: enable + build devuelve los idiomas y el vCard.
    assert.equal(cli(db, 'enable', OTRA).status, 0);
    const otra = build(repo);
    assert.equal(otra.status, 0, otra.stderr);
    for (const ruta of ['es/index.html', 'pt/index.html', 'fr/index.html', 'zh/index.html', 'contacto.vcf']) {
      assert.ok(existsSync(join(repo, OTRA, ruta)), `falta ${OTRA}/${ruta} tras enable`);
    }
    assert.match(readFileSync(join(repo, OTRA, 'contacto.vcf'), 'utf8'), /56900000003/);
    assert.match(readFileSync(join(repo, OTRA, 'index.html'), 'utf8'), /<h1 class="hl" id="nombre">Otra Persona<\/h1>/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build se ejecuta igual si se invoca por una ruta con symlink y rechaza argumentos', () => {
  const { dir, repo } = repoTemporal();
  try {
    const enlace = join(dir, 'cards.mjs');
    symlinkSync(join(repo, 'scripts/cards.mjs'), enlace);
    const r = spawnSync(process.execPath, [enlace, 'build'], { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(join(repo, 'zh/index.html')), 'no escribió zh/index.html');
    const mal = build(repo, RAIZ_SLUG);
    assert.equal(mal.status, 1);
    assert.match(mal.stderr, /argumentos de más/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Copia del árbol del repo temporal (rutas → contenido o destino del enlace) para comprobar que nada cambió.
function foto(dir, rel = '') {
  const out = {};
  for (const nombre of readdirSync(join(dir, rel)).sort()) {
    const r = rel ? `${rel}/${nombre}` : nombre;
    const info = lstatSync(join(dir, r));
    if (info.isSymbolicLink()) out[r] = `-> ${readlinkSync(join(dir, r))}`;
    else if (info.isDirectory()) Object.assign(out, foto(dir, r));
    else out[r] = readFileSync(join(dir, r), 'utf8');
  }
  return out;
}

test('build rechaza --db de otra base y no toca el repo', () => {
  const { dir, repo } = repoTemporal();
  try {
    const otraBase = baseTemporal();
    const antes = foto(repo);
    const r = build(repo, '--db', otraBase);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /build no recibe --db/);
    assert.deepEqual(foto(repo), antes, 'el repo temporal cambió');
    const propia = build(repo, '--db', join(repo, 'data/cards.json'));
    assert.equal(propia.status, 0, propia.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build sale sin borrar nada si una carpeta vigente es symlink', () => {
  const { dir, repo } = repoTemporal();
  try {
    const fuera = join(dir, 'fuera');
    mkdirSync(fuera);
    writeFileSync(join(fuera, 'dato.txt'), 'no borrar');
    symlinkSync(fuera, join(repo, OTRA));
    const obsoleta = 'viej000001';
    mkdirSync(join(repo, obsoleta));
    writeFileSync(join(repo, obsoleta, 'index.html'), 'x');
    writeFileSync(join(repo, 'data/build-manifest.json'), JSON.stringify({ version: 1, slugs: [OTRA, obsoleta] }));
    const antes = foto(repo);
    const r = build(repo);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, new RegExp(`${OTRA}: no se puede generar la carpeta \\(es un symlink\\)`));
    assert.deepEqual(foto(repo), antes, 'build tocó el disco antes de fallar');
    assert.deepEqual(readdirSync(fuera), ['dato.txt']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('build reemplaza un archivo generado que es symlink sin escribir en su destino', () => {
  const { dir, repo } = repoTemporal();
  try {
    assert.equal(build(repo).status, 0);
    const fuera = join(dir, 'fuera.vcf');
    writeFileSync(fuera, 'no tocar');
    const vcf = join(repo, OTRA, 'contacto.vcf');
    rmSync(vcf);
    symlinkSync(fuera, vcf);
    const r = build(repo);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(fuera, 'utf8'), 'no tocar');
    assert.ok(lstatSync(vcf).isFile(), 'contacto.vcf sigue siendo symlink');
    assert.match(readFileSync(vcf, 'utf8'), /^BEGIN:VCARD/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

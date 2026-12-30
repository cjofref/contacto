// Landing de Politropia: campo company, páginas en inglés y español, vCard con datos de Politropia
// y alta por CLI. Datos sintéticos, nunca la base real salvo la tarjeta raíz (solo lectura).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../scripts/build-pages.mjs';
import { validateDb } from '../scripts/cards-db.mjs';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const CRISTOBAL = JSON.parse(readFileSync(join(raiz, 'data/cards.json'), 'utf8')).cards.find((c) => c.root);
const POLI = {
  slug: 'p0l1t0p1a1', active: true, company: 'politropia', firstName: 'Ana', lastName: 'Sintética',
  role: { en: 'Head of AI', es: 'Líder de IA' }, phone: '+56900000009', email: 'ana@ejemplo.test', linkedin: 'ana-sint',
};
const SITIO = buildSite({ cards: [CRISTOBAL, POLI] });

test('company acepta monitorone y politropia, y rechaza otra empresa', () => {
  assert.deepEqual(validateDb({ version: 1, cards: [CRISTOBAL, POLI] }), []);
  assert.deepEqual(validateDb({ version: 1, cards: [CRISTOBAL, { ...POLI, company: 'monitorone' }] }), []);
  const errores = validateDb({ version: 1, cards: [CRISTOBAL, { ...POLI, company: 'acme' }] });
  assert.ok(errores.some((e) => /company/.test(e)), errores.join('\n'));
});

test('la tarjeta raíz no puede ser de Politropia', () => {
  const errores = validateDb({ version: 1, cards: [{ ...CRISTOBAL, company: 'politropia' }] });
  assert.ok(errores.some((e) => /company: la tarjeta raíz/.test(e)), errores.join('\n'));
});

test('una tarjeta de Politropia genera solo inglés, /es/ y su vCard', () => {
  const rutas = [...SITIO.keys()].filter((r) => r.startsWith(`${POLI.slug}/`)).sort();
  assert.deepEqual(rutas, [`${POLI.slug}/contacto.vcf`, `${POLI.slug}/es/index.html`, `${POLI.slug}/index.html`]);
});

test('las páginas de Politropia usan su plantilla, sus textos y nada de MonitorOne', () => {
  const en = SITIO.get(`${POLI.slug}/index.html`);
  const es = SITIO.get(`${POLI.slug}/es/index.html`);
  for (const html of [en, es]) {
    assert.match(html, /css\/politropia\.css/);
    assert.match(html, /assets\/politropia\/logo-horizontal\.png/);
    assert.match(html, /Ana <span class="grad">Sintética<\/span>/);
    assert.doesNotMatch(html, /Monitor ?One|styles\.css|pipedrive/i);
    assert.doesNotMatch(html, /\{\{|\{[a-zA-Z]+\}/, 'quedó una clave sin sustituir');
  }
  assert.match(en, /<html lang="en">/);
  assert.match(en, /Head of AI · <strong>Politropia/);
  assert.match(en, /https:\/\/politropia\.com\/en\/#hablemos/);
  assert.match(es, /<html lang="es">/);
  assert.match(es, /Líder de IA · <strong>Politropia/);
  assert.match(es, /https:\/\/politropia\.com\/#hablemos/);
  // Solo dos idiomas: el selector y los hreflang no ofrecen pt, fr ni zh.
  assert.equal([...en.matchAll(/data-lang="/g)].length, 2);
  assert.doesNotMatch(en, /hreflang="(pt|fr|zh)/);
});

test('los href/src locales de las páginas de Politropia existen', () => {
  for (const ruta of [`${POLI.slug}/index.html`, `${POLI.slug}/es/index.html`]) {
    const html = SITIO.get(ruta);
    const refs = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1])
      .filter((r) => !/^(https?:|tel:|mailto:|weixin:|#|data:)/.test(r) && !r.endsWith('.vcf') && !r.includes('?lang='));
    assert.ok(refs.length >= 4, `pocas referencias en ${ruta}`);
    for (const ref of refs) {
      const destino = ref.endsWith('/') ? join(ref, 'index.html') : ref;
      const archivo = join(raiz, dirname(ruta), destino);
      assert.ok(existsSync(archivo) || SITIO.has(join(dirname(ruta), destino)), `no existe ${ref} desde ${ruta}`);
    }
  }
});

test('el vCard de Politropia lleva su empresa, su web y su foto; la raíz sigue en MonitorOne', () => {
  const vcf = String(SITIO.get(`${POLI.slug}/contacto.vcf`));
  assert.match(vcf, /\r\nORG;CHARSET=UTF-8:Politropia\r\n/);
  assert.match(vcf, /\r\nURL:https:\/\/politropia\.com\r\n/);
  const foto = readFileSync(join(raiz, 'assets/politropia/vcard-photo.jpg')).toString('base64');
  assert.ok(vcf.replace(/\r\n /g, '').includes(foto), 'la foto debe ser el isotipo de Politropia');
  const raizVcf = String(SITIO.get('contacto.vcf'));
  assert.match(raizVcf, /\r\nORG;CHARSET=UTF-8:MonitorOne\r\n/);
});

test('CLI: add y edit aceptan --company y list la muestra', () => {
  const ruta = join(mkdtempSync(join(tmpdir(), 'cards-poli-')), 'cards.json');
  writeFileSync(ruta, `${JSON.stringify({ version: 1, cards: [{ ...CRISTOBAL }] }, null, 2)}\n`);
  const cli = (...args) => spawnSync(process.execPath, ['scripts/cards.mjs', ...args, '--db', ruta], { cwd: raiz, encoding: 'utf8' });
  const alta = cli('add', '--first-name', 'Beto', '--last-name', 'Prueba', '--role-en', 'Engineer',
    '--phone', '+56900000002', '--email', 'beto@ejemplo.test', '--company', 'politropia');
  assert.equal(alta.status, 0, alta.stderr);
  const nueva = JSON.parse(readFileSync(ruta, 'utf8')).cards.find((c) => c.firstName === 'Beto');
  assert.equal(nueva.company, 'politropia');
  assert.match(cli('list').stdout, /politropia\s+Beto Prueba/);
  const mala = cli('edit', nueva.slug, '--company', 'acme');
  assert.equal(mala.status, 1);
  assert.match(mala.stderr, /company/);
});

test('dist de Firebase: solo tarjetas de Politropia y los archivos que cargan', async () => {
  const { armarFirebase } = await import('../scripts/firebase-dist.mjs');
  const rutas = [...armarFirebase({ empresa: 'politropia', cards: [CRISTOBAL, POLI] }).keys()].sort();
  assert.deepEqual(rutas, [
    'assets/politropia/apple-touch-icon.png',
    'assets/politropia/favicon-32.png',
    'assets/politropia/isotipo.svg',
    'assets/politropia/logo-horizontal.png',
    'css/politropia.css',
    `${POLI.slug}/contacto.vcf`,
    `${POLI.slug}/es/index.html`,
    `${POLI.slug}/index.html`,
  ]);
  for (const r of rutas.filter((x) => !x.startsWith(POLI.slug))) assert.ok(existsSync(join(raiz, r)), `falta ${r}`);
});

test('las tarjetas de Politropia apuntan a Firebase y urlDe da esa dirección', async () => {
  const { site } = JSON.parse(readFileSync(join(raiz, 'i18n/politropia.json'), 'utf8'));
  assert.equal(site, 'https://politropia-tarjetas.web.app/');
  assert.match(SITIO.get(`${POLI.slug}/index.html`), new RegExp(`<meta property="og:url" content="${site}${POLI.slug}/">`));
  const { urlDe } = await import('../scripts/cards.mjs');
  assert.equal(urlDe(POLI), `${site}${POLI.slug}/`);
  assert.equal(urlDe(CRISTOBAL), 'https://m1-contacto.web.app/');
});

test('dist de Firebase de MonitorOne: raíz y tarjetas de MonitorOne, nada de Politropia', async () => {
  const { armarFirebase } = await import('../scripts/firebase-dist.mjs');
  const M1 = { ...POLI, slug: 'm0n1t0r0n1', company: 'monitorone' };
  const rutas = [...armarFirebase({ empresa: 'monitorone', cards: [CRISTOBAL, M1, POLI] }).keys()];
  for (const r of ['index.html', 'es/index.html', 'zh/index.html', 'contacto.vcf', 'css/styles.css', `${M1.slug}/pt/index.html`, `${M1.slug}/contacto.vcf`]) {
    assert.ok(rutas.includes(r), `falta ${r}`);
  }
  assert.ok(!rutas.some((r) => r.startsWith(`${POLI.slug}/`) || r.includes('politropia')), 'se coló Politropia');
});

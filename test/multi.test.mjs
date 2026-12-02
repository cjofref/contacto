import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from '../scripts/build-pages.mjs';
import { validateDb } from '../scripts/cards-db.mjs';

const leer = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const { site, locales } = JSON.parse(leer('../i18n/strings.json'));
const CRISTOBAL = JSON.parse(leer('../data/cards.json')).cards.find((c) => c.root);
const MULTI = JSON.parse(leer('./fixtures/cards-multi.json'));
const [CON_WECHAT, SOLO_EN, INACTIVA, HOSTIL] = MULTI.cards;
const DIRS = ['', 'es/', 'pt/', 'fr/', 'zh/'];
const SITIO = buildSite({ cards: [CRISTOBAL, ...MULTI.cards] });
const activas = [CON_WECHAT, SOLO_EN, HOSTIL];

test('la base sintética de prueba es válida', () => {
  const errores = validateDb({ version: 1, cards: [CRISTOBAL, ...MULTI.cards] });
  assert.deepEqual(errores, []);
});

test('buildSite genera la raíz, 6 archivos por tarjeta activa y solo index.html por inactiva', () => {
  const esperadas = new Set(['contacto.vcf']);
  for (const d of DIRS) esperadas.add(`${d}index.html`);
  for (const c of [CRISTOBAL, ...activas]) {
    for (const d of DIRS) esperadas.add(`${c.slug}/${d}index.html`);
    esperadas.add(`${c.slug}/contacto.vcf`);
  }
  esperadas.add(`${INACTIVA.slug}/index.html`);
  assert.deepEqual([...SITIO.keys()].sort(), [...esperadas].sort());
});

test('la raíz y su vCard son idénticas a golden/', () => {
  for (const ruta of ['index.html', 'es/index.html', 'pt/index.html', 'fr/index.html', 'zh/index.html', 'contacto.vcf']) {
    assert.equal(String(SITIO.get(ruta)), leer(`./fixtures/golden/${ruta}`), `${ruta} difiere de golden`);
  }
});

for (const card of activas) {
  test(`[${card.slug}] enlaces locales, hreflang cruzados y noindex en las 5 páginas`, () => {
    for (const l of Object.values(locales)) {
      const ruta = `${card.slug}/${l.dir}index.html`;
      const html = SITIO.get(ruta);
      assert.match(html, /<meta name="robots" content="noindex">/, `${ruta}: sin noindex`);
      const alternos = [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)]
        .map((m) => `${m[1]} ${m[2]}`).sort();
      const esperados = [
        ...Object.entries(locales).filter(([, o]) => o !== l).map(([h, o]) => `${h} ${site}${card.slug}/${o.dir}`),
        `x-default ${site}${card.slug}/`,
      ].sort();
      assert.deepEqual(alternos, esperados, `${ruta}: hreflang`);
      assert.match(html, new RegExp(`<meta property="og:url" content="${site}${card.slug}/${l.dir}">`));
      // Enlaces locales: cada uno resuelve a una página del sitio generado o a un archivo del repo.
      const refs = [...html.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
        .filter((r) => !/^(https?:|tel:|mailto:|weixin:|#|data:)/.test(r));
      assert.ok(refs.length >= 5, `${ruta}: faltan referencias locales`);
      for (const ref of refs) {
        const destino = posix.normalize(posix.join(posix.dirname(ruta), ref.replace(/[?#].*$/, '')));
        const enSitio = SITIO.has(destino) || SITIO.has(posix.join(destino, 'index.html'));
        assert.ok(enSitio || existsSync(fileURLToPath(new URL(`../${destino}`, import.meta.url))), `${ruta}: ${ref} no existe`);
      }
      assert.ok(html.includes(`href="${l.dir ? '../' : ''}contacto.vcf" download`), `${ruta}: vCard de la tarjeta`);
    }
  });

  test(`[${card.slug}] redirección por idioma solo en <slug>/ y noindex ausente en la raíz`, () => {
    assert.match(SITIO.get(`${card.slug}/index.html`), /location\.replace/);
    for (const d of DIRS.slice(1)) assert.doesNotMatch(SITIO.get(`${card.slug}/${d}index.html`), /location\.replace/);
    assert.doesNotMatch(SITIO.get('index.html'), /noindex/);
  });
}

test('la tarjeta inactiva no revela teléfono, correo ni nombre y no genera vCard', () => {
  const html = SITIO.get(`${INACTIVA.slug}/index.html`);
  assert.match(html, /<meta name="robots" content="noindex">/);
  for (const dato of ['56900000013', '+56900000013', 'elena', INACTIVA.firstName, INACTIVA.lastName, INACTIVA.role.en]) {
    assert.ok(!html.toLowerCase().includes(dato.toLowerCase()), `la inactiva expone "${dato}"`);
  }
  assert.ok(!SITIO.has(`${INACTIVA.slug}/contacto.vcf`));
  assert.ok(![...SITIO.keys()].some((k) => k.startsWith(`${INACTIVA.slug}/`) && k !== `${INACTIVA.slug}/index.html`));
});

test('el cargo solo en inglés se muestra en inglés en las 5 páginas', () => {
  for (const d of DIRS) {
    assert.match(SITIO.get(`${SOLO_EN.slug}/${d}index.html`), /<p class="role">Field Technician<\/p>/, `${d || 'en'}: cargo`);
  }
});

test('sin WeChat ni LinkedIn no hay sus botones; con WeChat sí', () => {
  for (const d of DIRS) {
    const sin = SITIO.get(`${SOLO_EN.slug}/${d}index.html`).replace(/<script>[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(sin, /weixin:|btn-wechat|linkedin/i, `${d || 'en'}: quedó WeChat o LinkedIn`);
  }
  assert.match(SITIO.get(`${CON_WECHAT.slug}/zh/index.html`), /btn-wechat/);
  assert.match(SITIO.get(`${CON_WECHAT.slug}/index.html`), /marta_ejemplo1/);
  assert.match(SITIO.get(`${CON_WECHAT.slug}/index.html`), /linkedin\.com\/in\/marta-ejemplo/);
});

test('el nombre hostil sale escapado y su {role} no se expande', () => {
  for (const d of DIRS) {
    const html = SITIO.get(`${HOSTIL.slug}/${d}index.html`);
    assert.match(html, /Eva &lt;b&gt;&quot;x&quot; &amp; \{role\}/, `${d || 'en'}: nombre escapado`);
    assert.doesNotMatch(html, /<b>/, `${d || 'en'}: etiqueta sin escapar`);
    assert.doesNotMatch(html, /Eva <b>|& \{role\}"|& Tester/, `${d || 'en'}: expansión de {role}`);
  }
});

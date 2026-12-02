import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { buildPages, buildSite } from '../scripts/build-pages.mjs';

const raiz = new URL('../', import.meta.url).pathname;
const leerStrings = () => JSON.parse(readFileSync(join(raiz, 'i18n/strings.json'), 'utf8'));
const CRISTOBAL = JSON.parse(readFileSync(join(raiz, 'data/cards.json'), 'utf8')).cards.find((c) => c.root);
// Tarjeta sintética: nunca datos reales de terceros.
const SINTETICA = {
  slug: 'abcde12345', active: true, firstName: 'Ana', lastName: 'Prueba', role: { en: 'Engineer' },
  phone: '+56900000002', email: 'ana@ejemplo.test',
};

test('el generador produce exactamente las 5 páginas por idioma', () => {
  const rutas = [...buildPages().keys()].sort();
  assert.deepEqual(rutas, ['es/index.html', 'fr/index.html', 'index.html', 'pt/index.html', 'zh/index.html']);
});

test('los archivos versionados son idénticos a lo que genera buildSite', () => {
  for (const [ruta, contenido] of buildSite()) {
    const archivo = join(raiz, ruta);
    assert.ok(existsSync(archivo), `falta ${ruta}: corré node scripts/cards.mjs build`);
    assert.equal(readFileSync(archivo, 'utf8'), contenido, `${ruta} está desincronizada: corré node scripts/cards.mjs build`);
  }
});

test('buildSite cubre todas las tarjetas de data/cards.json con su vCard solo si están activas', () => {
  const { cards } = JSON.parse(readFileSync(join(raiz, 'data/cards.json'), 'utf8'));
  const sitio = buildSite();
  for (const card of cards) {
    assert.ok(sitio.has(`${card.slug}/index.html`), `falta ${card.slug}/index.html`);
    assert.equal(sitio.has(`${card.slug}/contacto.vcf`), card.active, `${card.slug}: vCard según active`);
  }
});

test('el manifiesto de build coincide con las carpetas <slug>/ existentes y con la base', () => {
  const { slugs } = JSON.parse(readFileSync(join(raiz, 'data/build-manifest.json'), 'utf8'));
  const { cards } = JSON.parse(readFileSync(join(raiz, 'data/cards.json'), 'utf8'));
  const carpetas = readdirSync(raiz)
    .filter((n) => /^[a-z0-9]{10}$/.test(n) && statSync(join(raiz, n)).isDirectory() && existsSync(join(raiz, n, 'index.html')));
  assert.deepEqual([...slugs].sort(), carpetas.sort());
  assert.deepEqual([...slugs].sort(), cards.map((c) => c.slug).sort());
});

test('una clave que falta en strings.json hace fallar el generador', () => {
  const strings = leerStrings();
  delete strings.locales.fr.save;
  assert.throws(() => buildPages({ strings }), /\{\{save\}\}/);
});

test('los textos y campos de strings.json se escapan al entrar al HTML', () => {
  const strings = leerStrings();
  const fr = strings.locales.fr;
  fr.save = 'Guardar "ya" & <b>';
  fr.flag = '"&';
  fr.code = 'f"r';
  fr.htmlLang = 'fr&"';
  const paginas = buildPages({ strings });
  const html = paginas.get('fr/index.html');
  assert.match(html, /Guardar &quot;ya&quot; &amp; &lt;b&gt;/);
  assert.doesNotMatch(html, /<b>/);
  for (const [ruta, h] of paginas) {
    assert.match(h, /<span class="fl" aria-hidden="true">&quot;&amp;<\/span>/, `flag sin escapar en ${ruta}`);
    assert.match(h, /data-lang="f&quot;r"/, `code sin escapar en ${ruta}`);
    assert.match(h, /lang="fr&amp;&quot;" data-lang/, `htmlLang sin escapar en ${ruta}`);
  }
});

test('el hreflang de strings.json se escapa en los alternos y el selector', () => {
  const strings = leerStrings();
  const { fr } = strings.locales;
  delete strings.locales.fr;
  strings.locales['fr"&'] = fr;
  const html = buildPages({ strings }).get('index.html');
  assert.match(html, /<link rel="alternate" hreflang="fr&quot;&amp;"/);
  assert.match(html, /hreflang="fr&quot;&amp;" lang=/);
});

test('wechatWide llena el botón ancho y wechatCircle el círculo, nunca ambos; {id} sale del WeChat de la tarjeta', () => {
  const strings = leerStrings();
  const paginas = buildPages({ strings, card: { ...CRISTOBAL, wechat: 'abc"<9' } });
  for (const [ruta, html] of paginas) {
    const ancho = ruta === 'zh/index.html';
    assert.equal(html.includes('btn-wechat'), ancho, `${ruta}: botón ancho`);
    assert.equal((html.match(/<li><a class="circle" href="weixin:\/\//g) || []).length, ancho ? 0 : 1, `${ruta}: círculo`);
    assert.doesNotMatch(html, /\{id\}|\{\{wechat/, `${ruta}: marcador sin sustituir`);
    assert.match(html, /abc&quot;&lt;9/, `${ruta}: ID escapado`);
    assert.doesNotMatch(html, /abc"<9/);
  }
  assert.match(paginas.get('index.html'), /data-copied="WeChat ID copied: abc&quot;&lt;9"/);
  assert.match(paginas.get('zh/index.html'), /data-copied="已复制微信号：abc&quot;&lt;9"/);
});

test('sin WeChat en la tarjeta no hay botón ancho, círculo ni data-id; con WeChat falta la etiqueta → falla', () => {
  for (const [ruta, html] of buildPages({ card: SINTETICA })) {
    const sinScripts = html.replace(/<script>[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(sinScripts, /weixin:|btn-wechat|data-id=|data-wechat/, `${ruta}: quedó WeChat`);
    assert.match(html, /<p class="wechat-status" id="wechat-status" role="status"><\/p>/, `${ruta}: aviso`);
  }
  const strings = leerStrings();
  delete strings.locales['pt-BR'].wechatOpen;
  assert.doesNotThrow(() => buildPages({ strings, card: SINTETICA }), 'sin WeChat no se exigen sus textos');
  assert.throws(() => buildPages({ strings }), /\{\{wechatOpen\}\}/);
});

test('sin LinkedIn en la tarjeta no hay círculo de LinkedIn', () => {
  for (const [ruta, html] of buildPages({ card: SINTETICA })) {
    assert.doesNotMatch(html, /linkedin/i, `${ruta}: quedó LinkedIn`);
    assert.match(html, /href="tel:\+56900000002"/);
    assert.match(html, /href="mailto:ana@ejemplo\.test"/);
  }
});

test('las claves {…} se sustituyen antes de escapar y una clave desconocida hace fallar', () => {
  const card = { ...SINTETICA, firstName: 'A<b>', lastName: '"{role}" & c' };
  const html = buildPages({ card }).get('index.html');
  assert.match(html, /<title>A&lt;b&gt; &quot;\{role\}&quot; &amp; c · MonitorOne<\/title>/, 'el {role} del nombre no se expande');
  assert.match(html, /<h1 class="hl" id="nombre">A&lt;b&gt; &quot;\{role\}&quot; &amp; c<\/h1>/);
  assert.doesNotMatch(html, /<b>/);
  const strings = leerStrings();
  strings.locales.fr.title = '{apodo} · MonitorOne';
  assert.throws(() => buildPages({ strings }), /\{apodo\}/);
});

test('el cargo cae al inglés y firstNameAscii y roleInline caen a firstName y role', () => {
  const paginas = buildPages({ card: SINTETICA });
  for (const html of paginas.values()) assert.match(html, /<p class="role">Engineer<\/p>/);
  assert.match(paginas.get('fr/index.html'), /Carte de contact de Ana Prueba, Engineer de MonitorOne/);
  assert.match(paginas.get('index.html'), /text=Hi%20Ana%2C/);
});

test('las páginas por slug llevan noindex, hreflang y og:url del slug y la redirección por idioma', () => {
  const sitio = buildSite({ cards: [CRISTOBAL, SINTETICA, { ...SINTETICA, slug: 'zzzzz00000', active: false }] });
  const { site } = leerStrings();
  const html = sitio.get('abcde12345/index.html');
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /location\.replace/);
  assert.match(html, new RegExp(`<link rel="alternate" hreflang="es" href="${site}abcde12345/es/">`));
  assert.match(sitio.get('abcde12345/es/index.html'), new RegExp(`<meta property="og:url" content="${site}abcde12345/es/">`));
  assert.match(sitio.get('abcde12345/es/index.html'), /href="\.\.\/\.\.\/css\/styles\.css"/);
  assert.match(sitio.get('abcde12345/es/index.html'), /href="\.\.\/contacto\.vcf" download/);
  assert.ok(sitio.has('abcde12345/contacto.vcf'));
  assert.doesNotMatch(sitio.get('index.html'), /noindex/);
  assert.deepEqual([...sitio.keys()].filter((k) => k.startsWith('zzzzz00000/')), ['zzzzz00000/index.html']);
  assert.match(sitio.get('zzzzz00000/index.html'), /noindex/);
});

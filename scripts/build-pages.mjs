// Genera el sitio desde templates/, i18n/strings.json y data/cards.json.
// buildPages arma las 5 páginas por idioma de una tarjeta; buildSite arma el sitio completo
// (raíz, carpetas <slug>/ y vCards). Escribe y limpia el disco `node scripts/cards.mjs build`.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDb, empresaDe } from './cards-db.mjs';
import { buildVcard } from './vcard.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const SLUG = /^[a-z0-9]{10}$/;

const leerJson = (ruta) => JSON.parse(readFileSync(join(RAIZ, ruta), 'utf8'));
const leerTexto = (ruta) => readFileSync(join(RAIZ, ruta), 'utf8');
const tarjetaRaiz = (cards) => {
  const raices = cards.filter((c) => c.root === true);
  if (raices.length !== 1) throw new Error(`cards: debe haber exactamente una tarjeta raíz (hay ${raices.length})`);
  return raices[0];
};

const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

// Sustituye las claves {clave} de un texto de strings.json en una sola pasada: lo que entra
// desde la tarjeta no se vuelve a examinar, así un nombre con «{role}» no se expande.
// Una clave sin valor hace fallar el generador. El escape HTML se aplica después, sobre el resultado.
function sustituir(texto, valores, donde) {
  return String(texto).replace(/\{(\w+)\}/g, (_, k) => {
    if (!Object.hasOwn(valores, k)) throw new Error(`strings.json: falta el valor {${k}} en ${donde}`);
    return valores[k];
  });
}

// Reemplaza {{clave}} de una plantilla; una clave sin valor hace fallar el generador.
function rellenar(template, vars, donde) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!Object.hasOwn(vars, k)) throw new Error(`plantilla: falta el valor {{${k}}} para ${donde}`);
    return vars[k];
  });
}

// Google Fonts solo donde aporta: el chino usa la pila del sistema (Montserrat y Lato no tienen
// glifos CJK) y así su primer pintado no depende de fonts.googleapis.com, poco fiable desde China.
const FUENTES = `  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lato:wght@400;700&family=Montserrat:wght@600;700;800&display=swap">
`;
const SIN_FUENTES = new Set(['zh-Hans']);

// Redirección por idioma, en la página en inglés de cada tarjeta (raíz y <slug>/). Orden: ?lang=xx,
// idioma guardado, navigator.languages (gana el primer prefijo soportado); sin coincidencia, inglés.
// Los destinos son relativos a la página, así que sirven igual en la raíz y en <slug>/.
function scriptRaiz(destinos) {
  return `  <script>
  (function () {
    var D = ${JSON.stringify(destinos)};
    var ok = function (c) { return Object.prototype.hasOwnProperty.call(D, c); };
    var l = (new URLSearchParams(location.search).get('lang') || '').toLowerCase().slice(0, 2);
    if (ok(l)) { try { localStorage.setItem('contacto.lang', l); } catch (e) { /* sin almacenamiento */ } }
    else { l = ''; try { l = localStorage.getItem('contacto.lang') || ''; } catch (e) { /* sin almacenamiento */ } }
    if (!ok(l)) {
      l = 'en';
      var L = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
      for (var i = 0; i < L.length; i++) { var c = String(L[i]).toLowerCase().slice(0, 2); if (ok(c)) { l = c; break; } }
    }
    if (D[l]) location.replace(D[l]);
  })();
  </script>
`;
}

const WECHAT_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 4C5.4 4 2 6.7 2 10.2c0 2 1.1 3.7 2.8 4.8L4 18l3.1-1.6c.8.2 1.6.3 2.4.3"/><path d="M22 14.5c0-2.8-2.7-5-6-5s-6 2.2-6 5 2.7 5 6 5c.7 0 1.4-.1 2-.3l3 .8-.9-2.6c1.1-.9 1.9-2 1.9-2.9z"/></svg>';
const LINKEDIN_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6.5 8.6A1.9 1.9 0 106.5 4.8a1.9 1.9 0 000 3.8zM4.9 10h3.2v9.1H4.9zM10 10h3v1.3c.5-.9 1.6-1.6 3.1-1.6 3 0 3.6 2 3.6 4.5v4.9h-3.2v-4.4c0-1.1 0-2.4-1.5-2.4s-1.7 1.1-1.7 2.3v4.5H10z"/></svg>';
// Textos de WeChat de cada idioma: solo se usan (y se exigen) si la tarjeta tiene WeChat.
const TEXTOS_WECHAT = new Set(['wechat', 'wechatCopied', 'wechatOpen', 'wechatAria', 'wechatClose', 'wechatManual']);
const NOINDEX = '  <meta name="robots" content="noindex">\n';

// Páginas por idioma de una tarjeta. Con `slug` salen bajo <slug>/ con noindex; sin él, en la raíz.
export function buildPages({
  strings = leerJson('i18n/strings.json'),
  template = leerTexto('templates/page.html'),
  card = tarjetaRaiz(loadDb(join(RAIZ, 'data/cards.json')).cards),
  slug = '',
} = {}) {
  const { site, locales } = strings;
  const prefijo = slug ? `${slug}/` : '';
  const lista = Object.entries(locales).map(([hreflang, l]) => ({ hreflang, ...l }));
  const destinos = Object.fromEntries(lista.map((l) => [l.code, l.dir]));
  const paginas = new Map();

  for (const actual of lista) {
    // base sube hasta la raíz del sitio (assets, css); local, hasta la carpeta de la tarjeta.
    const local = actual.dir ? '../' : '';
    const base = '../'.repeat(`${prefijo}${actual.dir}`.split('/').length - 1);
    // Enlace al inglés con ?lang=en para que la página en inglés no vuelva a redirigir.
    const hrefDe = (l) => (l.dir ? `${local}${l.dir}` : `${local || './'}?lang=en`);
    const otras = lista.filter((l) => l !== actual);
    const hreflang = [
      ...otras.map((l) => `  <link rel="alternate" hreflang="${esc(l.hreflang)}" href="${site}${prefijo}${l.dir}">\n`),
      `  <link rel="alternate" hreflang="x-default" href="${site}${prefijo}">\n`,
    ].join('');
    const langMenu = lista.map((l) => {
      const actualAttr = l === actual ? ' aria-current="true"' : '';
      return `          <li><a href="${esc(hrefDe(l))}" hreflang="${esc(l.hreflang)}" lang="${esc(l.htmlLang)}" data-lang="${esc(l.code)}"${actualAttr}><span class="fl" aria-hidden="true">${esc(l.flag)}</span><span>${esc(l.name)}</span></a></li>\n`;
    }).join('');

    // Datos de la tarjeta para este idioma: el cargo cae al inglés si falta el idioma.
    const role = card.role[actual.code] ?? card.role.en;
    const valores = {
      name: `${card.firstName} ${card.lastName}`,
      firstName: card.firstName,
      firstNameAscii: card.firstNameAscii ?? card.firstName,
      role,
      roleInline: card.roleInline?.[actual.code] ?? role,
      ...(card.wechat ? { id: card.wechat } : {}),
    };
    // Primero se sustituyen las claves {…} con el texto crudo; recién después se escapa.
    const textos = {};
    for (const [k, v] of Object.entries(actual)) {
      if (!card.wechat && TEXTOS_WECHAT.has(k)) continue;
      textos[k] = typeof v === 'string' ? sustituir(v, valores, `${actual.hreflang}.${k}`) : v;
    }
    const crudo = (k) => {
      if (!Object.hasOwn(textos, k)) throw new Error(`plantilla: falta el valor {{${k}}} para ${actual.hreflang}`);
      return textos[k];
    };
    const texto = (k) => esc(crudo(k));

    // WeChat: botón ancho solo donde wechatWide (zh-Hans); en las demás, cuarto círculo.
    // Sin WeChat en la tarjeta no hay botón, círculo ni data-id en el aviso.
    const ancho = actual.wechatWide === true;
    let wechatWide = '';
    let wechatCircle = '';
    let wechatData = '';
    if (card.wechat) {
      const aria = texto('wechatAria');
      if (ancho) wechatWide = `        <a class="btn btn-wa btn-wechat" href="weixin://" data-wechat aria-label="${aria}">\n          ${WECHAT_SVG}\n          <span aria-hidden="true">${texto('wechat')} · ${esc(card.wechat)}</span>\n        </a>\n`;
      else wechatCircle = `          <li><a class="circle" href="weixin://" data-wechat aria-label="${aria}">${WECHAT_SVG}</a></li>\n`;
      wechatData = ` data-id="${esc(card.wechat)}" data-copied="${texto('wechatCopied')}" data-manual="${texto('wechatManual')}" data-open="${texto('wechatOpen')}" data-close="${texto('wechatClose')}"`;
    }
    const linkedinCircle = card.linkedin
      ? `          <li><a class="circle" href="${esc(`https://www.linkedin.com/in/${card.linkedin}`)}" target="_blank" rel="noopener" aria-label="LinkedIn">${LINKEDIN_SVG}</a></li>\n`
      : '';

    const vars = {
      ...Object.fromEntries(Object.entries(textos).map(([k, v]) => [k, esc(v)])),
      base,
      site,
      pageUrl: `${site}${prefijo}${actual.dir}`,
      name: esc(valores.name),
      firstName: esc(card.firstName),
      lastName: esc(card.lastName),
      role: esc(role),
      telHref: esc(`tel:${card.phone}`),
      mailHref: esc(`mailto:${card.email}`),
      waHref: esc(`https://wa.me/${card.phone.replace(/^\+/, '')}?text=${encodeURIComponent(crudo('wa'))}`),
      vcfHref: `${local}contacto.vcf`,
      linkedinCircle,
      wechatWide,
      wechatCircle,
      wechatData,
      robots: slug ? NOINDEX : '',
      hreflang,
      langMenu,
      rootScript: actual.dir ? '' : scriptRaiz(destinos),
      fonts: SIN_FUENTES.has(actual.hreflang) ? '' : FUENTES,
    };
    paginas.set(`${prefijo}${actual.dir}index.html`, rellenar(template, vars, actual.hreflang));
  }
  return paginas;
}

// Página neutra de una tarjeta dada de baja: sin datos de la persona, con noindex.
function paginaInactiva(strings, template, slug) {
  const { inactive } = strings;
  if (!inactive) throw new Error('strings.json: falta inactive');
  const vars = {
    ...Object.fromEntries(Object.entries(inactive).map(([k, v]) => [k, esc(v)])),
    base: '../',
    fonts: FUENTES,
  };
  return rellenar(template, vars, `${slug}/ (inactiva)`);
}

// Landing de cada empresa: textos, plantilla, foto del vCard y datos de empresa del vCard.
// MonitorOne usa los parámetros de buildSite (así las pruebas pueden inyectarlos); las demás
// empresas se leen del disco solo si alguna tarjeta las usa.
const EMPRESAS_SITIO = {
  politropia: () => ({
    strings: leerJson('i18n/politropia.json'),
    template: leerTexto('templates/page-politropia.html'),
    foto: readFileSync(join(RAIZ, 'assets/politropia/vcard-photo.jpg')),
    vcard: { org: 'Politropia', url: 'https://politropia.com' },
  }),
};

// Sitio completo: ruta relativa al repo → contenido. La raíz (5 páginas y contacto.vcf) sale de la
// tarjeta root, siempre de MonitorOne; cada tarjeta activa tiene además <slug>/ con las páginas de su
// empresa y su contacto.vcf, y cada inactiva solo <slug>/index.html neutro.
export function buildSite({
  strings = leerJson('i18n/strings.json'),
  template = leerTexto('templates/page.html'),
  inactiveTemplate = leerTexto('templates/inactive.html'),
  cards = loadDb(join(RAIZ, 'data/cards.json')).cards,
  foto = readFileSync(join(RAIZ, 'assets/vcard-photo.jpg')),
  empresas = EMPRESAS_SITIO,
} = {}) {
  const raiz = tarjetaRaiz(cards);
  const sitio = new Map(buildPages({ strings, template, card: raiz }));
  sitio.set('contacto.vcf', buildVcard(raiz, foto));
  const cargadas = new Map();
  const empresaDeTarjeta = (card) => {
    const nombre = empresaDe(card);
    if (nombre === 'monitorone') return { strings, template, foto, vcard: undefined };
    if (!Object.hasOwn(empresas, nombre)) throw new Error(`cards: empresa desconocida "${nombre}"`);
    if (!cargadas.has(nombre)) cargadas.set(nombre, empresas[nombre]());
    return cargadas.get(nombre);
  };
  for (const card of cards) {
    // El slug es una ruta en disco: sin el formato exacto no se genera nada.
    if (typeof card.slug !== 'string' || !SLUG.test(card.slug)) throw new Error(`cards: slug inválido "${card.slug}"`);
    if (!card.active) {
      sitio.set(`${card.slug}/index.html`, paginaInactiva(strings, inactiveTemplate, card.slug));
      continue;
    }
    const e = empresaDeTarjeta(card);
    for (const [ruta, html] of buildPages({ strings: e.strings, template: e.template, card, slug: card.slug })) sitio.set(ruta, html);
    sitio.set(`${card.slug}/contacto.vcf`, buildVcard(card, e.foto, e.vcard));
  }
  return sitio;
}

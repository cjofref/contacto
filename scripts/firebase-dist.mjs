#!/usr/bin/env node
// Arma una carpeta por sitio de Firebase Hosting (proyecto prj-internal-cjf): dist/m1-contacto/ con la
// raíz y las tarjetas de MonitorOne, y dist/politropia-tarjetas/ con las de Politropia, cada una solo
// con las páginas de su empresa y los archivos que cargan. Publicar:
// node scripts/firebase-dist.mjs && npx -y firebase-tools deploy --only hosting
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build-pages.mjs';
import { empresaDe, loadDb } from './cards-db.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
// Sitio de Firebase Hosting de cada empresa (debe coincidir con firebase.json y el site de sus textos).
export const SITIOS = { monitorone: 'm1-contacto', politropia: 'politropia-tarjetas' };

const refsLocales = (texto) => [...texto.matchAll(/\b(?:href|src)="([^"]+)"/g)]
  .map((m) => m[1].replace(/&amp;/g, '&').replace(/[?#].*$/, ''))
  .filter((r) => r && !/^(https?:|tel:|mailto:|weixin:|data:|#)/.test(r));
const refsCss = (texto) => [...texto.matchAll(/url\((?:"|')?([^)"']+)(?:"|')?\)/g)]
  .map((m) => m[1]).filter((r) => !/^(data:|https?:)/.test(r));

// Contenido de la carpeta: ruta relativa → contenido generado (Buffer/string) o null si se copia
// del repo tal cual. Las páginas salen de buildSite, así que no dependen de haber corrido build.
// Una ruta es de la empresa de la tarjeta cuya carpeta la contiene; lo que no está bajo ninguna
// carpeta de tarjeta (la raíz y su contacto.vcf) es de MonitorOne.
export function armarFirebase({ empresa = 'politropia', cards = loadDb(join(RAIZ, 'data/cards.json')).cards, sitio = buildSite({ cards }) } = {}) {
  const duenoDe = (ruta) => {
    const card = cards.find((c) => ruta.startsWith(`${c.slug}/`));
    return card ? empresaDe(card) : 'monitorone';
  };
  const salida = new Map();
  const pendientes = [];
  for (const [ruta, contenido] of sitio) {
    if (duenoDe(ruta) !== empresa) continue;
    salida.set(ruta, contenido);
    if (ruta.endsWith('.html')) pendientes.push([ruta, String(contenido)]);
  }
  // Archivos del repo que cargan las páginas (CSS, logos, íconos) y lo que el CSS pide con url().
  while (pendientes.length) {
    const [desde, texto] = pendientes.pop();
    const refs = desde.endsWith('.css') ? refsCss(texto) : refsLocales(texto);
    for (const ref of refs) {
      const ruta = posix.normalize(posix.join(posix.dirname(desde), ref));
      if (ruta.startsWith('..')) throw new Error(`${desde}: ${ref} sale del sitio`);
      if (salida.has(ruta) || sitio.has(ruta) || sitio.has(posix.join(ruta, 'index.html')) || ref.endsWith('/')) continue;
      salida.set(ruta, null);
      if (ruta.endsWith('.css')) pendientes.push([ruta, readFileSync(join(RAIZ, ruta), 'utf8')]);
    }
  }
  return salida;
}

function escribir() {
  const cards = loadDb(join(RAIZ, 'data/cards.json')).cards;
  const sitio = buildSite({ cards });
  rmSync(join(RAIZ, 'dist'), { recursive: true, force: true });
  for (const [empresa, nombre] of Object.entries(SITIOS)) {
    const destino = join(RAIZ, 'dist', nombre);
    const contenido = armarFirebase({ empresa, cards, sitio });
    for (const [ruta, valor] of contenido) {
      const archivo = join(destino, ruta);
      mkdirSync(dirname(archivo), { recursive: true });
      if (valor === null) copyFileSync(join(RAIZ, ruta), archivo);
      else writeFileSync(archivo, valor);
    }
    console.log(`dist/${nombre}: ${contenido.size} archivos`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) escribir();

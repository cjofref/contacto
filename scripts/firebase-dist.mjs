#!/usr/bin/env node
// Arma dist/firebase/, la carpeta que se publica en Firebase Hosting (proyecto prj-internal-cjf,
// sitio politropia-tarjetas): solo las tarjetas de Politropia y los archivos que sus páginas cargan.
// Las de MonitorOne siguen en GitHub Pages. Publicar: node scripts/firebase-dist.mjs && npx firebase-tools deploy
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './build-pages.mjs';
import { empresaDe, loadDb } from './cards-db.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DESTINO = 'dist/firebase';

const refsLocales = (texto) => [...texto.matchAll(/\b(?:href|src)="([^"]+)"/g)]
  .map((m) => m[1].replace(/&amp;/g, '&').replace(/[?#].*$/, ''))
  .filter((r) => r && !/^(https?:|tel:|mailto:|weixin:|data:|#)/.test(r));
const refsCss = (texto) => [...texto.matchAll(/url\((?:"|')?([^)"']+)(?:"|')?\)/g)]
  .map((m) => m[1]).filter((r) => !/^(data:|https?:)/.test(r));

// Contenido de la carpeta: ruta relativa → contenido generado (Buffer/string) o null si se copia
// del repo tal cual. Las páginas salen de buildSite, así que no dependen de haber corrido build.
export function armarFirebase({ cards = loadDb(join(RAIZ, 'data/cards.json')).cards, sitio = buildSite({ cards }) } = {}) {
  const slugs = cards.filter((c) => empresaDe(c) === 'politropia').map((c) => c.slug);
  const salida = new Map();
  const pendientes = [];
  for (const [ruta, contenido] of sitio) {
    if (!slugs.some((s) => ruta.startsWith(`${s}/`))) continue;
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
  const destino = join(RAIZ, DESTINO);
  rmSync(destino, { recursive: true, force: true });
  const contenido = armarFirebase();
  for (const [ruta, valor] of contenido) {
    const archivo = join(destino, ruta);
    mkdirSync(dirname(archivo), { recursive: true });
    if (valor === null) copyFileSync(join(RAIZ, ruta), archivo);
    else writeFileSync(archivo, valor);
  }
  console.log(`${DESTINO}: ${contenido.size} archivos`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) escribir();

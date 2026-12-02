#!/usr/bin/env node
// Administra data/cards.json, la base de tarjetas. Es el único archivo que la modifica.
// Uso: node scripts/cards.mjs <comando> [opciones] [--db <ruta>]
//   list                     lista las tarjetas
//   add <campos>             crea una tarjeta activa con slug nuevo
//   edit <slug> <campos>     cambia campos (nunca el slug); un valor vacío borra un campo opcional
//   disable <slug>           da de baja la tarjeta (conserva el registro y la URL)
//   enable <slug>            la reactiva
//   url <slug>               imprime la URL a grabar en el tag
//   validate                 valida la base sin modificarla
//   build                    genera el sitio (raíz y <slug>/), limpia carpetas obsoletas y escribe
//                            data/build-manifest.json
// Campos: --first-name --last-name --first-name-ascii --phone --email --linkedin --wechat
//         --role-<idioma> --role-inline-<idioma>   (idiomas: en es pt fr zh)
import {
  readFileSync, writeFileSync, mkdirSync, realpathSync, lstatSync, readdirSync, rmSync, existsSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { IDIOMAS, loadDb, saveDb, validateDb, newSlug } from './cards-db.mjs';
import { buildSite } from './build-pages.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');

// Opción de línea de comandos → campo de la tarjeta.
const SIMPLES = {
  'first-name': 'firstName',
  'last-name': 'lastName',
  'first-name-ascii': 'firstNameAscii',
  phone: 'phone',
  email: 'email',
  linkedin: 'linkedin',
  wechat: 'wechat',
};
const OBLIGATORIOS = new Set(['firstName', 'lastName', 'phone', 'email']);

const OPCIONES = { db: { type: 'string' }, slug: { type: 'string' } };
for (const opcion of Object.keys(SIMPLES)) OPCIONES[opcion] = { type: 'string' };
for (const idioma of IDIOMAS) {
  OPCIONES[`role-${idioma}`] = { type: 'string' };
  OPCIONES[`role-inline-${idioma}`] = { type: 'string' };
}

class ErrorUso extends Error {}

// Aplica las opciones a la tarjeta. Un valor vacío borra el campo (la validación decide si se puede).
export function aplicarCampos(card, valores) {
  const asignar = (obj, clave, valor) => {
    if (valor === '') delete obj[clave];
    else obj[clave] = valor;
  };
  for (const [opcion, campo] of Object.entries(SIMPLES)) {
    if (valores[opcion] === undefined) continue;
    if (valores[opcion] === '' && OBLIGATORIOS.has(campo)) throw new ErrorUso(`${campo}: obligatorio, no se puede borrar`);
    asignar(card, campo, valores[opcion]);
  }
  for (const [prefijo, campo] of [['role', 'role'], ['role-inline', 'roleInline']]) {
    for (const idioma of IDIOMAS) {
      const valor = valores[`${prefijo}-${idioma}`];
      if (valor === undefined) continue;
      card[campo] ??= {};
      asignar(card[campo], idioma, valor);
    }
  }
  // roleInline es opcional: si quedó sin idiomas, se quita entero.
  if (card.roleInline && Object.keys(card.roleInline).length === 0) delete card.roleInline;
}

// Lee la base; archivo inexistente o JSON roto salen como error de uso que nombra la base.
function leer(ruta) {
  try {
    return loadDb(ruta);
  } catch (error) {
    if (error.code === 'ENOENT') throw new ErrorUso(`base: no existe ${ruta}`);
    if (error instanceof SyntaxError) throw new ErrorUso(`base: JSON inválido en ${ruta} (${error.message})`);
    throw error;
  }
}

// Lee la base y comprueba su forma antes de que los comandos recorran db.cards:
// una base editada a mano debe fallar nombrando el campo, no con un TypeError.
function cargar(ruta) {
  const db = leer(ruta);
  if (db === null || typeof db !== 'object' || Array.isArray(db)) throw new ErrorUso('base: debe ser un objeto');
  if (!Array.isArray(db.cards)) throw new ErrorUso('cards: debe ser una lista');
  db.cards.forEach((card, i) => {
    if (card === null || typeof card !== 'object' || Array.isArray(card)) throw new ErrorUso(`cards[${i}]: debe ser un objeto`);
  });
  return db;
}

function buscar(db, slug) {
  if (!slug) throw new ErrorUso('slug: falta el slug de la tarjeta');
  const card = db.cards.find((c) => c.slug === slug);
  if (!card) throw new ErrorUso(`slug: no existe la tarjeta "${slug}"`);
  return card;
}

// Valida y recién entonces guarda; con errores no toca el archivo.
function guardar(ruta, db) {
  const errores = validateDb(db);
  if (errores.length) throw new ErrorUso(errores.join('\n'));
  saveDb(ruta, db);
}

export function urlDe(card) {
  const { site } = JSON.parse(readFileSync(join(RAIZ, 'i18n/strings.json'), 'utf8'));
  // La tarjeta raíz ya está grabada con la URL del sitio: se mantiene esa.
  return card.root ? site : `${site}${card.slug}/`;
}

const SLUG = /^[a-z0-9]{10}$/;
const MANIFIESTO = 'data/build-manifest.json';

// Carpeta <slug>/ que build puede tocar: nombre con formato de slug, directorio real (no symlink)
// y ruta resuelta dentro del repo. Si no cumple devuelve el motivo; si cumple, null.
function motivoParaNoTocar(raiz, nombre) {
  if (typeof nombre !== 'string' || !SLUG.test(nombre)) return 'no es un slug';
  const ruta = join(raiz, nombre);
  let info;
  try {
    info = lstatSync(ruta);
  } catch (error) {
    if (error.code === 'ENOENT') return 'no existe';
    throw error;
  }
  if (info.isSymbolicLink()) return 'es un symlink';
  if (!info.isDirectory()) return 'no es una carpeta';
  if (!realpathSync(ruta).startsWith(realpathSync(raiz) + sep)) return 'queda fuera del repo';
  return null;
}

const real = (ruta) => (existsSync(ruta) ? realpathSync(ruta) : resolve(ruta));

function leerManifiesto(raiz) {
  const ruta = join(raiz, MANIFIESTO);
  if (!existsSync(ruta)) return [];
  let manifiesto;
  try {
    manifiesto = JSON.parse(readFileSync(ruta, 'utf8'));
  } catch (error) {
    throw new ErrorUso(`manifiesto: JSON inválido en ${ruta} (${error.message})`);
  }
  if (!Array.isArray(manifiesto?.slugs)) throw new ErrorUso('manifiesto: slugs debe ser una lista');
  return manifiesto.slugs;
}

// Escribe el sitio y limpia: borra las carpetas del manifiesto previo que ya no tienen tarjeta y,
// dentro de cada <slug>/, lo que el generador ya no produce (una baja conserva solo index.html).
function build(raiz, db) {
  const errores = validateDb(db);
  if (errores.length) throw new ErrorUso(errores.join('\n'));
  const sitio = buildSite({ cards: db.cards });
  const slugs = db.cards.map((c) => c.slug).sort();
  const previos = leerManifiesto(raiz);

  // Las carpetas vigentes se comprueban antes de borrar nada: si una no sirve, build sale sin tocar el disco.
  const existentes = slugs.filter((slug) => {
    const motivo = motivoParaNoTocar(raiz, slug);
    if (motivo === 'no existe') return false;
    if (motivo) throw new ErrorUso(`${slug}: no se puede generar la carpeta (${motivo})`);
    return true;
  });

  for (const nombre of previos) {
    if (slugs.includes(nombre)) continue;
    const motivo = motivoParaNoTocar(raiz, nombre);
    if (motivo === 'no existe') continue;
    if (motivo) {
      console.log(`ignorada ${nombre} del manifiesto: ${motivo}`);
      continue;
    }
    rmSync(join(raiz, nombre), { recursive: true });
    console.log(`borrada ${nombre}/`);
  }

  for (const slug of existentes) podar(join(raiz, slug), slug, sitio);

  for (const [ruta, contenido] of sitio) {
    const destino = join(raiz, ruta);
    mkdirSync(dirname(destino), { recursive: true });
    writeFileSync(destino, contenido);
  }
  writeFileSync(join(raiz, MANIFIESTO), `${JSON.stringify({ version: 1, slugs }, null, 2)}\n`);
  console.log(`escritos ${sitio.size} archivos; manifiesto con ${slugs.length} tarjetas`);
}

// Borra dentro de <slug>/ todo lo que no esté en el sitio generado ni sea carpeta de algo generado,
// y lo generado que no sea archivo regular (writeFileSync sobre un symlink escribiría en su destino).
// rmSync sobre un symlink borra el enlace, nunca su destino.
function podar(dir, relativo, sitio) {
  for (const nombre of readdirSync(dir)) {
    const rel = `${relativo}/${nombre}`;
    const ruta = join(dir, nombre);
    const info = lstatSync(ruta);
    if (sitio.has(rel) && info.isFile()) continue;
    const contieneGenerado = [...sitio.keys()].some((k) => k.startsWith(`${rel}/`));
    if (info.isDirectory() && contieneGenerado) {
      podar(ruta, rel, sitio);
      continue;
    }
    rmSync(ruta, { recursive: true, force: true });
    console.log(`borrado ${rel}`);
  }
}

function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: OPCIONES, allowPositionals: true });
  const [comando, slug, ...sobran] = positionals;
  if (sobran.length) throw new ErrorUso(`argumentos de más: ${sobran.join(' ')}`);
  const ruta = values.db ?? join(RAIZ, 'data/cards.json');
  if (values.slug !== undefined) throw new ErrorUso('slug: no se puede asignar ni cambiar; se genera al crear la tarjeta');
  // Solo add y edit reciben campos; list y validate tampoco reciben slug.
  const campos = Object.keys(values).filter((k) => k !== 'db');
  if (campos.length && !['add', 'edit'].includes(comando)) {
    throw new ErrorUso(`${comando} no recibe campos: ${campos.map((k) => `--${k}`).join(' ')}`);
  }
  if (slug && ['list', 'validate', 'build'].includes(comando)) throw new ErrorUso(`argumentos de más: ${slug}`);

  switch (comando) {
    case 'list': {
      for (const c of cargar(ruta).cards) {
        const estado = c.active ? 'activa' : 'inactiva';
        console.log(`${c.slug}  ${estado.padEnd(8)}  ${c.root ? 'raíz' : '    '}  ${c.firstName} ${c.lastName} · ${c.role?.en ?? '(sin role.en)'}`);
      }
      return;
    }
    case 'add': {
      if (slug) throw new ErrorUso('add no recibe slug: se genera uno nuevo');
      const db = cargar(ruta);
      const card = { slug: newSlug(db.cards.map((c) => c.slug)), active: true };
      aplicarCampos(card, values);
      db.cards.push(card);
      guardar(ruta, db);
      console.log(`creada ${card.slug}: ${urlDe(card)}`);
      return;
    }
    case 'edit': {
      const db = cargar(ruta);
      aplicarCampos(buscar(db, slug), values);
      guardar(ruta, db);
      console.log(`editada ${slug}`);
      return;
    }
    case 'disable':
    case 'enable': {
      const db = cargar(ruta);
      buscar(db, slug).active = comando === 'enable';
      guardar(ruta, db);
      console.log(`${comando === 'enable' ? 'activada' : 'desactivada'} ${slug}`);
      return;
    }
    case 'url': {
      console.log(urlDe(buscar(cargar(ruta), slug)));
      return;
    }
    case 'validate': {
      const errores = validateDb(leer(ruta));
      if (errores.length) throw new ErrorUso(errores.join('\n'));
      console.log('base válida');
      return;
    }
    case 'build': {
      // La salida va siempre a este repo; otra base dejaría la raíz publicada con datos ajenos.
      const base = join(RAIZ, 'data/cards.json');
      if (values.db !== undefined && real(values.db) !== real(base)) {
        throw new ErrorUso('build no recibe --db: genera siempre desde data/cards.json del repo');
      }
      build(RAIZ, cargar(base));
      return;
    }
    default:
      throw new ErrorUso(`comando desconocido: ${comando ?? '(ninguno)'}. Comandos: list add edit disable enable url validate build`);
  }
}

// Solo como CLI: importarlo (el generador usa urlDe y aplicarCampos) no ejecuta comandos.
// realpathSync: con una ruta por symlink argv[1] no coincide y el script saldría 0 sin hacer nada.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    // Errores de uso y de validación: mensaje que nombra el campo y código 1. Lo inesperado, con traza.
    const conocido = error instanceof ErrorUso || error.code?.startsWith('ERR_PARSE_ARGS');
    console.error(conocido ? `error: ${error.message}` : error);
    process.exitCode = 1;
  }
}

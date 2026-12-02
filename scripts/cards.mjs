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
// Campos: --first-name --last-name --first-name-ascii --phone --email --linkedin --wechat
//         --role-<idioma> --role-inline-<idioma>   (idiomas: en es pt fr zh)
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { IDIOMAS, loadDb, saveDb, validateDb, newSlug } from './cards-db.mjs';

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
function aplicarCampos(card, valores) {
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

function urlDe(card) {
  const { site } = JSON.parse(readFileSync(join(RAIZ, 'i18n/strings.json'), 'utf8'));
  // La tarjeta raíz ya está grabada con la URL del sitio: se mantiene esa.
  return card.root ? site : `${site}${card.slug}/`;
}

function main(argv) {
  const { values, positionals } = parseArgs({ args: argv, options: OPCIONES, allowPositionals: true });
  const [comando, slug, ...sobran] = positionals;
  if (sobran.length) throw new ErrorUso(`argumentos de más: ${sobran.join(' ')}`);
  const ruta = values.db ?? join(RAIZ, 'data/cards.json');
  if (values.slug !== undefined) throw new ErrorUso('slug: no se puede asignar ni cambiar; se genera al crear la tarjeta');

  switch (comando) {
    case 'list': {
      for (const c of loadDb(ruta).cards) {
        const estado = c.active ? 'activa' : 'inactiva';
        console.log(`${c.slug}  ${estado.padEnd(8)}  ${c.root ? 'raíz' : '    '}  ${c.firstName} ${c.lastName} · ${c.role.en}`);
      }
      return;
    }
    case 'add': {
      if (slug) throw new ErrorUso('add no recibe slug: se genera uno nuevo');
      const db = loadDb(ruta);
      const card = { slug: newSlug(db.cards.map((c) => c.slug)), active: true };
      aplicarCampos(card, values);
      db.cards.push(card);
      guardar(ruta, db);
      console.log(`creada ${card.slug}: ${urlDe(card)}`);
      return;
    }
    case 'edit': {
      const db = loadDb(ruta);
      aplicarCampos(buscar(db, slug), values);
      guardar(ruta, db);
      console.log(`editada ${slug}`);
      return;
    }
    case 'disable':
    case 'enable': {
      const db = loadDb(ruta);
      buscar(db, slug).active = comando === 'enable';
      guardar(ruta, db);
      console.log(`${comando === 'enable' ? 'activada' : 'desactivada'} ${slug}`);
      return;
    }
    case 'url': {
      console.log(urlDe(buscar(loadDb(ruta), slug)));
      return;
    }
    case 'validate': {
      const errores = validateDb(loadDb(ruta));
      if (errores.length) throw new ErrorUso(errores.join('\n'));
      console.log('base válida');
      return;
    }
    default:
      throw new ErrorUso(`comando desconocido: ${comando ?? '(ninguno)'}. Comandos: list add edit disable enable url validate`);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  // Errores de uso y de validación: mensaje que nombra el campo y código 1. Lo inesperado, con traza.
  const conocido = error instanceof ErrorUso || error.code?.startsWith('ERR_PARSE_ARGS') || error.code === 'ENOENT' || error instanceof SyntaxError;
  console.error(conocido ? `error: ${error.message}` : error);
  process.exitCode = 1;
}

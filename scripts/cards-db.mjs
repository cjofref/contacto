// Base de datos de tarjetas: data/cards.json. Carga, validación, guardado atómico y slugs.
// Sin dependencias: lo usan scripts/cards.mjs (único que escribe la base) y el generador.
import { readFileSync, openSync, writeSync, fsyncSync, closeSync, renameSync, unlinkSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

export const IDIOMAS = ['en', 'es', 'pt', 'fr', 'zh'];

// Nombres de carpetas del repo que un slug nunca puede tomar. Hoy ninguna tiene 10 caracteres,
// así que SLUG ya las excluye; la comprobación queda por si cambia el formato del slug o la lista.
export const RESERVADAS = new Set(['assets', 'css', 'docs', 'es', 'fr', 'i18n', 'pt', 'scripts', 'templates', 'test', 'zh', 'data']);

// Orden fijo de las claves al guardar: el diff de cards.json queda estable entre ediciones.
export const CAMPOS = ['slug', 'active', 'root', 'company', 'firstName', 'lastName', 'firstNameAscii', 'role', 'roleInline', 'phone', 'email', 'linkedin', 'wechat'];

// Empresa de la tarjeta: define la landing, los textos y los datos de empresa del vCard.
// Sin company la tarjeta es de MonitorOne (las tarjetas previas al campo no lo traen).
export const EMPRESAS = ['monitorone', 'politropia'];
export const empresaDe = (card) => card.company ?? 'monitorone';

const SLUG = /^[a-z0-9]{10}$/;
const E164 = /^\+[1-9][0-9]{7,14}$/;
const EMAIL = /^[^\s@"<>&;,?%#]+@[^\s@"<>&;,?%#]+\.[^\s@"<>&;,?%#]+$/;
const LINKEDIN = /^(?:[A-Za-z0-9-]|%[0-9A-Fa-f]{2}){3,100}$/;
const WECHAT = /^[A-Za-z][-_A-Za-z0-9]{5,19}$/;
// C0, DEL, C1 y los separadores de línea/párrafo Unicode: rompen el vCard y el HTML.
const CONTROL = /[\x00-\x1F\x7F-\x9F\u2028\u2029]/;
const ALFABETO = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function loadDb(ruta) {
  return JSON.parse(readFileSync(ruta, 'utf8'));
}

const esTexto = (v) => typeof v === 'string' && v.trim() !== '';

// Revisa un texto obligatorio u opcional; devuelve el error o null.
function revisarTexto(campo, valor, obligatorio) {
  if (valor === undefined) return obligatorio ? `${campo}: obligatorio` : null;
  if (!esTexto(valor)) return `${campo}: debe ser un texto no vacío`;
  if (CONTROL.test(valor)) return `${campo}: contiene caracteres de control`;
  return null;
}

// Revisa un objeto de textos por idioma (role, roleInline).
// Devuelve true si el objeto tiene forma válida (aunque algún texto falle).
function revisarPorIdioma(campo, valor, push) {
  if (valor === null || typeof valor !== 'object' || Array.isArray(valor)) {
    push(`${campo}: debe ser un objeto por idioma (${IDIOMAS.join(' ')})`);
    return false;
  }
  for (const [idioma, texto] of Object.entries(valor)) {
    if (!IDIOMAS.includes(idioma)) {
      push(`${campo}.${idioma}: idioma no admitido (${IDIOMAS.join(' ')})`);
      continue;
    }
    const error = revisarTexto(`${campo}.${idioma}`, texto, true);
    if (error) push(error);
  }
  return true;
}

function validarTarjeta(card, prefijo, errores) {
  const push = (msg) => errores.push(`${prefijo}.${msg}`);
  if (card === null || typeof card !== 'object' || Array.isArray(card)) {
    errores.push(`${prefijo}: debe ser un objeto`);
    return;
  }
  for (const clave of Object.keys(card)) {
    if (!CAMPOS.includes(clave)) push(`${clave}: campo desconocido`);
  }

  if (typeof card.slug !== 'string' || !SLUG.test(card.slug)) push('slug: debe tener 10 caracteres [a-z0-9]');
  else if (RESERVADAS.has(card.slug)) push(`slug: "${card.slug}" es una carpeta reservada`);
  if (typeof card.active !== 'boolean') push('active: debe ser booleano');
  if (card.root !== undefined && typeof card.root !== 'boolean') push('root: debe ser booleano');
  if (card.company !== undefined && !EMPRESAS.includes(card.company)) push(`company: debe ser una de ${EMPRESAS.join(' ')}`);

  for (const [campo, obligatorio] of [['firstName', true], ['lastName', true], ['firstNameAscii', false]]) {
    const error = revisarTexto(campo, card[campo], obligatorio);
    if (error) push(error);
  }

  if (card.role === undefined) push('role: obligatorio');
  else if (revisarPorIdioma('role', card.role, push) && card.role.en === undefined) push('role.en: obligatorio');
  if (card.roleInline !== undefined) revisarPorIdioma('roleInline', card.roleInline, push);

  // Formatos: primero caracteres de control (mensaje claro), después la regex del campo.
  const formatos = [
    ['phone', true, E164, 'debe estar en formato E.164 (+ y solo dígitos)'],
    ['email', true, EMAIL, 'correo inválido'],
    ['linkedin', false, LINKEDIN, 'handle inválido (letras, números, guion o %XX; 3 a 100)'],
    ['wechat', false, WECHAT, 'ID de WeChat inválido (letra inicial, 6 a 20 de [-_A-Za-z0-9])'],
  ];
  for (const [campo, obligatorio, regex, mensaje] of formatos) {
    const error = revisarTexto(campo, card[campo], obligatorio);
    if (error) push(error);
    else if (card[campo] !== undefined && !regex.test(card[campo])) push(`${campo}: ${mensaje}`);
  }
}

// Devuelve la lista de errores; vacía si la base es válida. Cada error nombra el campo.
export function validateDb(db) {
  const errores = [];
  if (db === null || typeof db !== 'object' || Array.isArray(db)) return ['base: debe ser un objeto'];
  // saveDb solo escribe version y cards: cualquier otra clave se perdería en silencio.
  for (const clave of Object.keys(db)) {
    if (clave !== 'version' && clave !== 'cards') errores.push(`${clave}: campo desconocido`);
  }
  if (db.version !== 1) errores.push('version: debe ser 1');
  if (!Array.isArray(db.cards)) return [...errores, 'cards: debe ser una lista'];

  const vistos = new Set();
  const raices = [];
  db.cards.forEach((card, i) => {
    const prefijo = `cards[${i}]`;
    validarTarjeta(card, prefijo, errores);
    if (card && typeof card.slug === 'string') {
      if (vistos.has(card.slug)) errores.push(`${prefijo}.slug: "${card.slug}" repetido`);
      vistos.add(card.slug);
    }
    if (card && card.root === true) raices.push({ card, prefijo });
  });

  if (raices.length !== 1) errores.push(`root: debe haber exactamente una tarjeta con root: true (hay ${raices.length})`);
  for (const { card, prefijo } of raices) {
    if (card.active !== true) errores.push(`${prefijo}.active: la tarjeta raíz no puede estar inactiva`);
    // La raíz ya está grabada como landing de MonitorOne (ADR-0001): no cambia de empresa.
    if (empresaDe(card) !== 'monitorone') errores.push(`${prefijo}.company: la tarjeta raíz es de monitorone`);
  }
  return errores;
}

// Copia con las claves en el orden de CAMPOS (y los idiomas en el de IDIOMAS).
function ordenar(card) {
  const salida = {};
  for (const campo of CAMPOS) {
    if (card[campo] === undefined) continue;
    if (campo === 'role' || campo === 'roleInline') {
      salida[campo] = {};
      for (const idioma of IDIOMAS) {
        if (card[campo][idioma] !== undefined) salida[campo][idioma] = card[campo][idioma];
      }
    } else {
      salida[campo] = card[campo];
    }
  }
  return salida;
}

// Valida y guarda de forma atómica: escribe <ruta>.<pid>.tmp, lo lleva a disco (fsync) y lo
// renombra sobre la base. El pid evita que dos ejecuciones simultáneas compartan el .tmp.
// Si algo falla antes del rename, el archivo anterior queda intacto y el .tmp se borra.
export function saveDb(ruta, db) {
  const errores = validateDb(db);
  if (errores.length) throw new Error(`base inválida:\n${errores.join('\n')}`);
  const texto = `${JSON.stringify({ version: db.version, cards: db.cards.map(ordenar) }, null, 2)}\n`;
  const tmp = `${ruta}.${process.pid}.tmp`;
  try {
    const fd = openSync(tmp, 'w');
    try {
      writeSync(fd, texto);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, ruta);
  } catch (error) {
    // Limpieza best-effort: si el .tmp no existe o no se puede borrar, el error que cuenta es el original.
    try { unlinkSync(tmp); } catch { /* sin .tmp que borrar */ }
    throw error;
  }
}

// Slug aleatorio de 10 caracteres [a-z0-9] que no repite uno existente ni una carpeta reservada.
export function newSlug(existentes = []) {
  const usados = new Set(existentes);
  for (;;) {
    let slug = '';
    // 252 es el mayor múltiplo de 36 bajo 256: descartar el resto evita sesgo de módulo.
    while (slug.length < 10) {
      for (const byte of randomBytes(16)) {
        if (byte < 252 && slug.length < 10) slug += ALFABETO[byte % 36];
      }
    }
    if (!usados.has(slug) && !RESERVADAS.has(slug)) return slug;
  }
}

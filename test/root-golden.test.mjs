import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = fileURLToPath(new URL('..', import.meta.url));
const golden = fileURLToPath(new URL('./fixtures/golden/', import.meta.url));

const RUTAS = ['index.html', 'es/index.html', 'pt/index.html', 'fr/index.html', 'zh/index.html', 'contacto.vcf'];

for (const ruta of RUTAS) {
  test(`la raíz no cambió: ${ruta}`, () => {
    const actual = readFileSync(raiz + ruta);
    const esperado = readFileSync(golden + ruta);
    assert.ok(actual.equals(esperado), `${ruta} difiere de test/fixtures/golden/${ruta}`);
  });
}

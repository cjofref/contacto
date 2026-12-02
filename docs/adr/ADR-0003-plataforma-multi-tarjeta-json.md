# ADR-0003: Plataforma multi-tarjeta estática con `data/cards.json` como única fuente

- **Fecha**: 2026-12-02
- **Estado**: accepted
- **Plan**: plataforma-tarjetas

## Contexto
La tarjeta de Cristóbal Jofré ya está grabada y funciona con `https://cjofref.github.io/contacto/` (ADR-0001). Ahora hay que entregar tarjetas NFC a otras personas del equipo, cada una con su propia URL, su vCard y las mismas cinco páginas por idioma, sin tocar la de Cristóbal. El sitio sigue siendo estático en GitHub Pages y el mantenimiento lo hace una sola persona.

## Opciones consideradas
Almacenamiento y publicación:
1. **Sitio estático + `data/cards.json` versionado** — sin servidor ni costo; el generador produce una carpeta por tarjeta y la salida se versiona como en ADR-0001.
2. **Servidor con SQLite** — permite edición en línea, pero exige hosting, respaldos y un punto de fallo en la URL de un tag ya grabado.
3. **Servicio gestionado de tarjetas digitales** — rápido, pero con costo recurrente y sin control del contacto ni de la marca.

Forma de la URL:
1. **Slug aleatorio de 10 caracteres `[a-z0-9]`** — no se puede adivinar ni enumerar, y no filtra el nombre.
2. **Slug legible derivado del nombre** — más bonito, pero revela quién tiene tarjeta, colisiona con homónimos y obliga a cambiar la URL si cambia el nombre.

Administración:
1. **CLI `scripts/cards.mjs`** — un comando por operación, validado y probado con `node:test`.
2. **Panel web** — exigiría servidor y autenticación, contradice la opción de sitio estático.

## Decisión
Sitio estático con `data/cards.json` como **única fuente** de datos de personas, administrado solo con `scripts/cards.mjs` (`list`, `add`, `edit`, `disable`, `enable`, `url`, `validate`, `build`), con slug aleatorio y sin panel web.

Detalles que fija esta decisión:

- **Esquema y guardado**: `scripts/cards-db.mjs` carga, valida y guarda. El guardado es atómico (archivo `.tmp` más `rename`), de modo que una interrupción deja la base anterior íntegra. Un error de validación sale con código 1, nombra el campo y no modifica el archivo.
- **Slug**: se genera al crear la tarjeta y **no cambia nunca**; `edit` no lo acepta.
- **Tarjeta raíz**: la de Cristóbal lleva `root: true`; sus páginas y su `contacto.vcf` se generan en la raíz del sitio y deben quedar byte a byte iguales a `test/fixtures/golden/`. `disable` de la raíz se rechaza.
- **vCard por tarjeta**: `scripts/vcard.mjs` genera el vCard 3.0 (CRLF, líneas de 75 octetos como máximo, `PHOTO` JPEG 128 px justo después de `FN`, según BUG-0001) con escape de `,`, `;` y `\`.
- **Generador**: `buildSite` en `scripts/build-pages.mjs` devuelve ruta→contenido para la raíz y para `<slug>/`. Cada tarjeta activa tiene cinco páginas y su vCard; las páginas de slug llevan `noindex`, `hreflang` cruzados y `og:url` propios. Los textos con datos de la persona usan variables (`{name}`, `{firstName}`, `{role}`) y los botones de LinkedIn y WeChat salen solo si la tarjeta tiene esos datos.
- **Baja por desactivación**: una tarjeta inactiva conserva su URL y sirve solo un `index.html` neutro (`templates/inactive.html`, con `noindex`), sin nombre, teléfono, correo ni vCard.
- **Limpieza**: `data/build-manifest.json` lista las carpetas generadas; `build` borra solo las del manifiesto que ya no tienen tarjeta, y solo si el nombre es un slug válido, es un directorio real y queda dentro del repo.
- **Un solo punto de entrada**: `node scripts/cards.mjs build` es el único build; `build-pages.mjs` es solo biblioteca.
- **Sin dependencias nuevas**: `node:test`, `node:fs` y `node:crypto`; Playwright sigue solo para el e2e.

## Justificación
Un tag necesita una URL que no caduque, y esa es justo la propiedad que pierde un servidor que se cae o un servicio que cambia de precio. Con un JSON versionado, cada alta o baja es un commit revisable y revertible con `git revert`. El slug aleatorio desacopla la URL del nombre, así que corregir un dato personal no rompe el tag. La CLI valida antes de escribir, por lo que la base no queda en un estado que el generador no pueda construir.

## Consecuencias
- El repo es público: todo lo que está en `cards.json` y en las páginas generadas es público. Solo se cargan datos profesionales y con consentimiento de la persona.
- La baja es una desactivación: el registro y la carpeta siguen en el historial de git, y la URL del tag responde 200 con la página neutra. Borrar los datos del historial exige reescribir git, fuera de este diseño.
- **La URL de un tag grabado no se regenera**: el slug no cambia nunca, de modo que una tarjeta se da de baja con `disable` en vez de recrearla. Perder una tarjeta física no obliga a regrabar ninguna otra.
- Un alta, edición o baja se publica con `build`, commit y `git push origin main`; no hay edición en línea.
- Editar `cards.json` a mano es posible pero `validate` y `build` rechazan lo que no cumple el esquema.
- Renombrar el repo `cjofref/contacto` sigue rompiendo todos los tags (consecuencia heredada de ADR-0001).

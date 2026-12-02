# Arquitectura v0.2.0 — NFC Contact

Documento en markdown con diagramas mermaid; la versión LaTeX queda pendiente. Decisiones en [ADR-0001](../adr/ADR-0001-sitio-estatico-github-pages.md) y [ADR-0003](../adr/ADR-0003-plataforma-multi-tarjeta-json.md).

## 1. HLD

**Qué es**: un sitio estático que un tag NFC abre y que entrega el contacto de una persona del equipo; cada tarjeta tiene su URL (`/<slug>/`) y la de Cristóbal Jofré sigue en la raíz. **Actores**: quien toca la tarjeta (iPhone o Android), quien administra las tarjetas (usa la CLI y publica) y GitHub Pages (hosting).

```mermaid
flowchart LR
  Persona([Persona con teléfono]) -->|toca| Tag[Tag NFC con la URL de la tarjeta]
  Tag --> Pages[GitHub Pages<br/>cjofref.github.io/contacto/ y /slug/]
  Persona --> Pages
  Pages -->|fuentes| GF[Google Fonts]
  Pages -->|contacto.vcf| Agenda[Agenda del teléfono]
  Pages -->|weixin://, wa.me, tel:, mailto:| Apps[WeChat, WhatsApp, teléfono, correo]
  Pages -->|Solicita tu demo| PD[Formulario Pipedrive]
```

Decisiones macro: sitio estático sin framework ni analytics, generador versionado y vCard 3.0 (ADR-0001); base de personas en `data/cards.json`, administrada solo por CLI, con slug aleatorio y baja por desactivación (ADR-0003).

## 2. LLD

| Módulo | Ruta | Función |
|---|---|---|
| Base de tarjetas | `data/cards.json` | Única fuente de datos de personas (esquema en la sección 6) |
| Base: carga y validación | `scripts/cards-db.mjs` | `loadDb`, `validateDb` (nombra el campo que falla), `saveDb` (escritura `.tmp` + `rename`), `newSlug` |
| CLI de administración | `scripts/cards.mjs` | `list`, `add`, `edit`, `disable`, `enable`, `url`, `validate`, `build`; único archivo que modifica `cards.json`; `build` limpia carpetas obsoletas con `data/build-manifest.json` |
| vCard por tarjeta | `scripts/vcard.mjs` | `buildVcard(card, foto)`: vCard 3.0 con escape, plegado a 75 octetos y `PHOTO` JPEG tras `FN` |
| Generador | `scripts/build-pages.mjs` | `buildPages` (5 páginas de una tarjeta) y `buildSite` (ruta→contenido de la raíz y de cada `<slug>/`); es biblioteca, no CLI |
| Datos de textos | `i18n/strings.json` | Textos de las 5 páginas (`en`, `es`, `pt-BR`, `fr`, `zh-Hans`) con variables `{name}`, `{firstName}`, `{role}`; Monitor One es global |
| Plantillas | `templates/page.html`, `templates/inactive.html` | Página de tarjeta con claves `{{…}}` y página neutra de las tarjetas dadas de baja |
| Validador | `scripts/validate-vcard.mjs` | Exige CRLF, FN, TEL y líneas de 75 octetos como máximo |
| Foto | `scripts/embed-vcard-photo.mjs` | Embebe `assets/vcard-photo.png` en `PHOTO` de `contacto.vcf` (idempotente) |
| Estilos | `css/styles.css` | Tema oscuro con variables `--mo-*` |
| Pruebas | `test/*.test.mjs`, `test/e2e.mjs`, `test/fixtures/golden/` | `node:test`, guardia de la raíz y Playwright móvil (390×844 y 360×640) |

Páginas generadas: la raíz (`index.html`, `es|pt|fr|zh/index.html`, `contacto.vcf`) de la tarjeta `root`, y por cada tarjeta activa `<slug>/index.html`, `<slug>/es|pt|fr|zh/index.html` y `<slug>/contacto.vcf`. Una tarjeta inactiva solo tiene `<slug>/index.html` neutro. Las páginas de slug llevan `noindex`.

## 3. Flujos

Ver [docs/diagrams/landing-nfc.md](../diagrams/landing-nfc.md). Regla de idioma en la raíz: `?lang=xx` válido, si no el idioma guardado en `contacto.lang`, si no el primer idioma soportado de `navigator.languages` (`zh-TW` y `zh-HK` van a `/zh/`), si no inglés.

```mermaid
flowchart TD
  A[Abre la raíz] --> B{¿?lang válido?}
  B -- sí --> C[Guardar y usar]
  B -- no --> D{¿Idioma guardado?}
  D -- sí --> C
  D -- no --> E{¿navigator.languages tiene es, pt, fr o zh?}
  E -- sí --> F[Ir a esa página con location.replace]
  E -- no --> G[Quedarse en inglés]
  C --> H{¿Es inglés?}
  H -- no --> F
  H -- sí --> G
```

### Alta de una tarjeta

```mermaid
sequenceDiagram
  actor Admin as Quien administra
  participant CLI as scripts/cards.mjs
  participant DB as data/cards.json
  participant Gen as buildSite
  participant Git as git y GitHub Pages
  Admin->>CLI: add --first-name ... --phone ... --email ...
  CLI->>CLI: validar campos y generar slug
  CLI->>DB: guardar (.tmp + rename)
  CLI-->>Admin: creada slug: URL
  Admin->>CLI: build
  CLI->>Gen: buildSite(cards)
  Gen-->>CLI: ruta a contenido
  CLI->>CLI: escribir slug/, limpiar obsoletas, manifiesto
  Admin->>Git: commit y push origin main
  Admin->>CLI: url slug (URL a grabar en el tag)
```

Con un error de validación, `add` sale con código 1, nombra el campo y no toca `cards.json`. La baja es `disable <slug>` y `build`: la URL sigue respondiendo con la página neutra.

## 4. Interacción entre componentes

Edición: `data/cards.json` (vía `scripts/cards.mjs`) + `i18n/strings.json` + `templates/*.html` → `buildSite` → páginas y vCard versionados en la raíz y en `<slug>/` → `git push origin main` → GitHub Pages. Los datos de la tarjeta raíz reproducen los archivos de `test/fixtures/golden/`. Botón de WeChat (solo si la tarjeta tiene WeChat): el clic copia el ID de la tarjeta (en la de Cristóbal, `cjofre13`) al portapapeles, muestra un aviso en el idioma de la página y navega a `weixin://dl/chat?cjofre13`; si el portapapeles falla, el aviso queda con «Abrir WeChat».

## 5. Tecnología (capas Technology y Application)

- Hosting: GitHub Pages desde `main`, raíz, con HTTPS; `contacto.vcf` se sirve como `text/x-vcard`.
- Dependencias de entrega: Google Fonts (no en chino). Sin base de datos, sin servidor propio, sin API.
- Peso: cada página con CSS y assets, menos de 300 KB (prueba HTML).

## 6. Schema de BD

No hay base de datos en línea: la base es el archivo `data/cards.json`, versionado (ADR-0003). Forma: `{ "version": 1, "cards": [ … ] }`. Cada tarjeta:

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `slug` | texto | sí | 10 caracteres `[a-z0-9]` aleatorios; no cambia; no puede ser una carpeta reservada |
| `active` | booleano | sí | `false` sirve la página neutra y no publica datos |
| `root` | booleano | no | Una sola tarjeta; sus páginas van en la raíz del sitio; no se puede desactivar |
| `firstName`, `lastName` | texto | sí | Sin caracteres de control |
| `firstNameAscii` | texto | no | Nombre sin tildes para el mensaje de WhatsApp |
| `role` | objeto por idioma | sí | Claves `en`, `es`, `pt`, `fr`, `zh`; `en` obligatorio y respaldo de los demás |
| `roleInline` | objeto por idioma | no | Variante del cargo dentro de frases |
| `phone` | texto | sí | E.164: `+` y de 8 a 15 dígitos |
| `email` | texto | sí | Con `@` y sin `"`, `<`, espacios ni caracteres de control |
| `linkedin` | texto | no | Handle `[A-Za-z0-9-]`, 3 a 100 caracteres |
| `wechat` | texto | no | Letra inicial y 6 a 20 de `[-_A-Za-z0-9]` |

`data/build-manifest.json` (`{ "version": 1, "slugs": [ … ] }`) lo escribe `build` y registra las carpetas generadas para limpiar las que dejen de tener tarjeta. `validate` y `build` rechazan campos desconocidos. El guardado es atómico (`.tmp` + `rename`).

## 7. Seguridad

- Superficie: solo archivos estáticos públicos; sin formularios propios ni secretos.
- El repo es público: los datos de `cards.json` y de las páginas (celular, correo corporativo, web, WeChat, LinkedIn) son profesionales y públicos; no se publican dirección ni cumpleaños.
- El slug aleatorio no es un secreto, solo evita enumerar y revelar nombres; las páginas de slug llevan `noindex`.
- Una tarjeta dada de baja deja de mostrar datos personales, aunque quedan en el historial de git.
- Todo valor se valida antes de guardarse (sin `"`, `<` ni caracteres de control) y se escapa al entrar en HTML y en el vCard.
- `build` solo borra carpetas del manifiesto con nombre de slug, directorio real y dentro del repo.
- Los enlaces externos del botón de demo llevan `target="_blank" rel="noopener"`.
- `localStorage` guarda solo el código de idioma bajo la clave `contacto.lang`, con `try/catch`.
- El tag NFC no se bloquea hasta probarlo en iPhone y Android ([docs/nfc-grabado.md](../nfc-grabado.md)).

## Crítico

| Ruta | Motivo | Evidencia | Visto en |
|---|---|---|---|
| `contacto.vcf` | la fase publica el sitio hacia afuera (push a Pages) y el vcf publicado queda en manos de terceros. Dos pasos requieren confirmación manual (5.4 y 5.5). Además, `/Users/cjofre/Projects/NFC_Contact` no es un repo git, así que 5.1 (commit y `git push origin main`) puede fallar sin un remoto configurado. | irreversibilidad (envío hacia afuera) y verificabilidad (el resultado solo se ve en producción y en teléfonos reales). /Users/cjofre/Projects/NFC_Contact/contacto.vcf:7 publica el celular `+56931929011` y el email de la línea 8, que son datos personales. La línea 3 lleva `N;CHARSET=UTF-8:Jofré F.`, y H6/CA-8 dependen de que iOS y Android la lean bien. Una vez publicado y grabado en un tag, el vcf queda en manos de terceros. /Users/cjofre/Projects/NFC_Contact/index.html:37-38 repite el mismo número en `tel:` y `wa.me`. Sin tests que cubran el entorno publicado: `test/e2e.mjs:14` toma `BASE_URL`, pero la prueba en iPhone y Android (5.5) es solo manual. | fase-5 @ 6ff5c59 |
| `index.html` | la fase reescribe el contrato público de 5 páginas, publica en vivo y es la base del tag NFC. Además toca el vCard y las pruebas que lo verifican. | scripts/build-pages.mjs (todavía no existe, se crea en 7.2) pasa a ser el generador único de index.html y de cuatro páginas nuevas. Todas son contrato público, porque son la URL que se graba en el tag NFC (.turbo/plan/nfc-landing-m1/plan.md:43). index.html:1-75 es la página actual y pasa a ser salida generada. La fase la sobrescribe, y hoy la cubre test/html.test.mjs, que asume una sola página. Irreversibilidad: 7.8 hace `git push origin main` y publica en vivo, y 7.4 hace commit de contacto.vcf. Una URL grabada en el tag se puede romper si cambia la ruta. El repo no es git, así que `git status` y los commits de 7.4 y 7.8 dependen de que exista un remoto (no lo verifiqué). Dominio y verificabilidad: la redirección por idioma (`navigator.languages`, `localStorage`) solo se verifica con Playwright. El mensaje de WhatsApp depende del idioma, y el contraste mínimo 4,5:1 y el límite de 300 KB se fijan en pruebas que hay que reescribir. No hay ADR, sección `## Crítico` ni contexto de memoria. | fase-7 @ 270f5c9 |
| `data/cards.json` | única fuente de los datos personales que se publican en un repo público; un campo mal cargado se publica con el `build` y el `git push`. | irreversibilidad (los datos publicados quedan en el historial de git y en manos de terceros) y dominio (`scripts/cards-db.mjs` valida formatos que entran en `mailto:`, `tel:` y el vCard). Sin prueba en el entorno publicado: solo se ve en producción. | fase-6 @ b935ad5 |
| `scripts/cards.mjs` | único archivo que modifica `cards.json` y que borra carpetas del sitio (`build` con el manifiesto). | irreversibilidad: `rmSync` sobre `<slug>/`; lo acotan `motivoParaNoTocar` (formato de slug, no symlink, dentro del repo) y las pruebas de limpieza. | fase-6 @ b935ad5 |
| `<slug>/contacto.vcf` | vCard generado por tarjeta, con celular y correo públicos; lo descargan terceros y lo leen iOS y Android. | verificabilidad: los teléfonos reales son la prueba final; la raíz queda fijada por `test/fixtures/golden/`. | fase-6 @ b935ad5 |

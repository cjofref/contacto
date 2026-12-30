# NFC Contact

Plataforma de tarjetas NFC de Monitor One. Cada tarjeta tiene su URL: la de Cristóbal Jofré es `https://m1-contacto.web.app/` y las demás de MonitorOne `https://m1-contacto.web.app/<slug>/` (ver «Publicar»). Al tocar el tag con un teléfono se abre la página, que presenta a Monitor One en cinco idiomas (inglés en la raíz de la tarjeta, `/es/`, `/pt/`, `/fr/`, `/zh/`) y permite guardar el contacto de la persona (`contacto.vcf`, vCard 3.0) en iPhone y Android. Es un sitio estático en Firebase Hosting.

## Requisitos

Node 22 o superior. Las dependencias solo sirven para el e2e (`npm install` instala Playwright).

## Administrar tarjetas

Los datos de las personas viven en `data/cards.json`, que solo modifica `scripts/cards.mjs` (decisión en [ADR-0003](docs/adr/ADR-0003-plataforma-multi-tarjeta-json.md)). Todo valor se valida antes de guardarse: si algo no cumple, el comando sale con código 1, nombra el campo y no toca el archivo.

- **Alta**: crea la tarjeta con un slug aleatorio de 10 caracteres (no cambia nunca):

  ```sh
  node scripts/cards.mjs add --first-name Ana --last-name Pérez \
    --role-en "Sales Manager" --role-es "Gerente Comercial" \
    --phone +56912345678 --email ana@example.com \
    --linkedin ana-perez --wechat ana_perez1
  ```

  Obligatorios: `--first-name`, `--last-name`, `--phone` (con `+`, formato internacional), `--email` y `--role-en`. Opcionales: `--company` (`monitorone`, por defecto, o `politropia`), `--linkedin`, `--wechat`, `--first-name-ascii`, el cargo en `es`, `pt`, `fr` y `zh` (`--role-<idioma>`; sin traducción se muestra el inglés) y `--role-inline-<idioma>`.

- **Empresa**: `--company politropia` genera la landing de Politropia (`templates/page-politropia.html`, `css/politropia.css`, textos en `i18n/politropia.json`) en inglés y en español (`/es/`), y un vCard con empresa Politropia, web politropia.com y el isotipo como foto (`assets/politropia/`). Sin `--company`, la tarjeta es de MonitorOne y tiene sus cinco idiomas. La tarjeta raíz siempre es de MonitorOne.
- **Edición**: `node scripts/cards.mjs edit <slug> --phone +56987654321`. Un valor vacío (`--wechat ""`) borra un campo opcional. El slug no se edita.
- **Baja**: `node scripts/cards.mjs disable <slug>`. La URL del tag sigue respondiendo, pero con una página neutra sin datos personales ni vCard. `enable <slug>` la reactiva. La tarjeta de Cristóbal (raíz) no se puede dar de baja.
- **Consultas**: `list` muestra las tarjetas, `url <slug>` imprime la URL a grabar en el tag y `validate` revisa la base sin modificarla.
- **Publicar**: genera el sitio y súbelo; GitHub Pages sirve la raíz de `main`.

  ```sh
  node scripts/cards.mjs build
  git add -A && git commit -m "feat(cards): alta de <nombre>" && git push origin main
  ```

  `build` escribe la raíz y `<slug>/` de cada tarjeta, borra las carpetas de tarjetas que ya no existen y actualiza `data/build-manifest.json`. La salida generada se versiona: haz commit de ella junto con `cards.json`.

El repo es público: carga solo datos profesionales y con el consentimiento de la persona. Después de la baja, los datos siguen en el historial de git.

## Publicar (Firebase Hosting)

Todas las tarjetas se publican en Firebase Hosting, proyecto `prj-internal-cjf`, con un sitio por empresa: MonitorOne en `https://m1-contacto.web.app/` (la raíz es la tarjeta de Cristóbal y las demás van en `<slug>/`) y Politropia en `https://politropia-tarjetas.web.app/<slug>/`. La dirección sale de `site` en `i18n/strings.json` y en `i18n/politropia.json`. GitHub Pages (`cjofref.github.io/contacto/`) quedó con la última versión publicada antes del cambio, y los tags ya grabados con esa dirección siguen funcionando.

```sh
node scripts/cards.mjs build
node scripts/firebase-dist.mjs          # arma dist/m1-contacto/ y dist/politropia-tarjetas/
npx -y firebase-tools deploy --only hosting
```

`firebase-dist.mjs` toma las páginas de `buildSite` y los archivos que esas páginas cargan, separados por empresa. Antes de desplegar por primera vez hay que iniciar sesión con `npx -y firebase-tools login`.

## Editar textos y foto

- **Textos de las páginas** (botones, pitch, módulos, mensaje de WhatsApp): edita `i18n/strings.json` (el nombre, el cargo y el WeChat salen de `data/cards.json`) y corre `node scripts/cards.mjs build`.
- **Contacto de la raíz**: `contacto.vcf` de la raíz lo genera `build` desde la tarjeta de Cristóbal; no se edita a mano. Valida cualquier vCard con:

  ```sh
  node scripts/validate-vcard.mjs contacto.vcf
  ```

- **Foto del contacto**: la foto del vCard es `assets/vcard-photo.jpg` (JPEG de 128 px, lección de BUG-0001). El logo original está en `assets/vcard-photo.png`.

## Pruebas

```sh
node --test
```

Cubre la base y la CLI, el vCard, el generador multi-tarjeta, la raíz de Cristóbal contra `test/fixtures/golden/`, el HTML (enlaces, colores, contraste, peso menor a 300 KB) y los estilos. El e2e móvil necesita un servidor local y Chromium:

```sh
npx playwright install chromium
python3 -m http.server 8000 &
BASE_URL=http://localhost:8000/ node test/e2e.mjs
```

Contra el sitio publicado: `BASE_URL=https://m1-contacto.web.app/ node test/e2e.mjs`. El e2e también recorre una tarjeta por slug (redirección por idioma, vCard y sin scroll horizontal a 390×844).

## Grabar el tag NFC

Sigue [docs/nfc-grabado.md](docs/nfc-grabado.md): URL de cada tarjeta (`url <slug>`), tipo de tag, pasos con NFC Tools y la regla de no bloquear el tag antes de probarlo en iPhone y Android.

## Más documentación

- [docs/adr/](docs/adr/): decisiones de diseño.
- [docs/arq/](docs/arq/): arquitectura.
- [CHANGELOG.md](CHANGELOG.md): cambios por versión.

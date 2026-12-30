# ADR-0004: Tarjetas por empresa (MonitorOne y Politropia) publicadas en Firebase Hosting

- **Fecha**: 2026-12-30
- **Estado**: accepted
- **Reemplaza en parte**: ADR-0001 (hosting en GitHub Pages) y ADR-0003 (raíz fija en `cjofref.github.io/contacto/`)

## Contexto
Hacía falta una segunda landing para el equipo de Politropia (Cristóbal Jofré, Felipe Gutierrez y Daniela Llano), con el estilo de politropia.com y sus logos, en inglés y español. Al publicarla, GitHub Pages dejó de desplegar: la cuenta `cjofref` tiene el presupuesto de Actions en $0 con «Usage blocked», y los jobs quedan en cola para siempre. Pasa tanto con los runners hospedados como con un runner propio en el Mac (`~/actions-runner`), al que GitHub nunca le entregó el job. Para desbloquearlo GitHub pide un método de pago, y la decisión es no registrar ninguno ni pedir ayuda en foros.

## Opciones consideradas
1. **Poner un método de pago en GitHub**: descartada por decisión del dueño de la cuenta.
2. **Runner propio en el Mac con un workflow de Pages**: probado dos veces; GitHub no le entrega el job.
3. **Cloudflare Pages**: gratis y sin Actions, pero agrega otra cuenta.
4. **Firebase Hosting en `prj-internal-cjf`** (el proyecto de pruebas, que ya tiene Firebase): gratis, se despliega desde el Mac con `firebase-tools` y admite un sitio por empresa.

## Decisión
- Cada tarjeta tiene `company` (`monitorone` por defecto, o `politropia`). La empresa define la plantilla (`templates/page.html` o `templates/page-politropia.html`), los textos (`i18n/strings.json`, cinco idiomas, o `i18n/politropia.json`, inglés y español), los estilos y los datos de empresa del vCard (ORG, URL y foto). La tarjeta raíz siempre es de MonitorOne.
- Todo se publica en Firebase Hosting (opción 4), con un sitio por empresa: `https://m1-contacto.web.app/` (`m1.web.app` estaba tomado) y `https://politropia-tarjetas.web.app/`. `scripts/firebase-dist.mjs` arma `dist/<sitio>/` con las páginas de cada empresa y los archivos que cargan; `firebase.json` define los dos sitios.
- GitHub Pages queda congelado con la última versión desplegada (commit `b2d9349`), solo para que sigan funcionando los tags grabados con `cjofref.github.io/contacto/`.

## Justificación
Firebase evita Actions por completo, no cuesta y reutiliza un proyecto y una cuenta que ya existen. Un sitio por empresa deja a cada marca con su propia dirección y su propia raíz.

## Consecuencias
- Publicar = `node scripts/cards.mjs build && node scripts/firebase-dist.mjs && npx -y firebase-tools deploy --only hosting`, con sesión de `firebase-tools` de `cristobal.jofre@tecnoandina.cl`.
- Los tags grabados con `cjofref.github.io` ya no reciben cambios; hay que regrabarlos con las direcciones nuevas.
- El workflow `.github/workflows/pages.yml` (runner propio) quedó deshabilitado y Pages en «Deploy from a branch»; el runner sigue instalado sin uso.
- Las direcciones `.web.app` quedan grabadas en los tags: cambiar a un dominio propio después obliga a regrabar.

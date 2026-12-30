# Changelog

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato se basa en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto se adhiere a [Versionado Semántico](https://semver.org/spec/v2.0.0.html).
El detalle de cada versión (qué, por qué, diagramas) está en `docs/changelog/`.

## [Unreleased]

## [0.3.0] - 2026-12-30

### Added
- Landing de Politropia para tarjetas de esa empresa, con su logo, colores y textos, en inglés y español.
- Cada tarjeta indica su empresa (MonitorOne o Politropia), y eso define su landing y la empresa del contacto descargable.
- Tarjetas de Politropia para Cristóbal Jofré, Felipe Gutierrez y Daniela Llano.

### Changed
- Todas las tarjetas se publican en Firebase Hosting: MonitorOne en `m1-contacto.web.app` y Politropia en `politropia-tarjetas.web.app` (GitHub Pages dejó de desplegar; ver ADR-0004).
- Los tags grabados con `cjofref.github.io/contacto/` siguen funcionando con la versión anterior, pero ya no reciben cambios.
- La prueba de peso cuenta solo los archivos que carga cada página.

## [0.2.0] - 2026-12-02

### Added
- Cada persona del equipo puede tener su tarjeta NFC con su propia dirección web, en cinco idiomas y con su contacto descargable.
- Las tarjetas se crean, editan, dan de baja y reactivan con un comando; los datos mal escritos se rechazan y nombran el campo.
- Una tarjeta dada de baja deja de mostrar datos personales, pero su dirección sigue respondiendo y el tag no se rompe.
- Los botones de LinkedIn y WeChat aparecen solo si la persona tiene esos datos.

### Changed
- La tarjeta de Cristóbal queda igual: mismo tag, misma dirección y mismo contacto.
- La guía para grabar el tag explica qué dirección grabar en cada tarjeta.

Detalle: [docs/changelog/v0.2.0.md](docs/changelog/v0.2.0.md)

## [0.1.0] - 2026-11-21

### Added
- Al tocar la tarjeta NFC se abre la landing de Monitor One con el botón «Guardar contacto» para iPhone y Android.
- La landing está en inglés, español, portugués, francés y chino, con selector de idioma y detección del idioma del teléfono.
- Botones de WhatsApp con mensaje prellenado, llamada, correo, LinkedIn, WeChat con el ID copiado y «Solicita tu demo».
- El contacto guardado incluye el ID de WeChat, el perfil social de LinkedIn y el logo de Monitor One como foto.
- Guía para grabar el tag NFC, con la regla de no bloquearlo antes de probarlo en iPhone y Android.

Detalle: [docs/changelog/v0.1.0.md](docs/changelog/v0.1.0.md)

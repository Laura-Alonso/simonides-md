# 12. Glosario

Términos ordenados alfabéticamente. Entre paréntesis, dónde se explican con más detalle.

---

**Action (acción)** — Un paquete reutilizable de pasos para GitHub Actions, escrito por otra persona o empresa. Se usa con `uses:`, por ejemplo `actions/checkout@v4` (descargar el código) o `tauri-apps/tauri-action@v0` (compilar Tauri). ([doc 5](05-github-actions.md))

**Ad-hoc (firma)** — Firma de macOS "sin identidad", gratuita. Evita el mensaje "está dañado" pero no el aviso de desarrollador no identificado. ([doc 7](07-avisos-de-seguridad-y-firma.md#74-gratis-firma-ad-hoc-en-macos-recomendado))

**Artefacto / Asset** — Cada archivo descargable adjunto a una Release (`.dmg`, `.exe`, `latest.json`…). ([doc 6](06-tu-primera-version.md))

**Base64** — Una forma de convertir un archivo binario (como un certificado) en texto, para poder guardarlo como secreto. ([doc 7](07-avisos-de-seguridad-y-firma.md))

**Borrador (draft)** — Una Release creada pero no publicada. Solo la ve quien administra el repo. ([doc 6](06-tu-primera-version.md))

**Branch (rama)** — Una línea de trabajo paralela en git. `main` es la principal; las mejoras se hacen en ramas aparte y luego se fusionan. ([doc 9](09-lanzar-mejoras-dia-a-dia.md))

**Build / compilar** — Convertir el código fuente en un programa ejecutable. `pnpm build` compila la interfaz; `pnpm tauri build` compila toda la app y genera instaladores. ([doc 4](04-compilar-en-tu-mac.md))

**Bundle (empaquetar)** — Meter el programa compilado en un formato instalable (`.app`, `.dmg`, `.msi`, `.exe`). ([doc 4](04-compilar-en-tu-mac.md))

**Caché** — Copia guardada de algo costoso de generar, para reutilizarla. En Actions, guardar `node_modules` y `target` entre ejecuciones acelera mucho. ([doc 5](05-github-actions.md))

**Cargo** — La herramienta de Rust para compilar y gestionar dependencias. `Cargo.toml` es su configuración; `Cargo.lock` fija las versiones exactas.

**Certificado** — Documento digital que acredita tu identidad para firmar programas. ([doc 7](07-avisos-de-seguridad-y-firma.md))

**CHANGELOG** — Archivo con la lista de cambios de cada versión, escrita para personas. ([doc 10](10-versiones-y-changelog.md#103-el-registro-de-cambios-changelogmd))

**CI (integración continua)** — Ejecutar automáticamente las comprobaciones con cada cambio. ([doc 1](01-conceptos-basicos.md#16-qué-es-cicd-y-github-actions))

**CD (entrega continua)** — Compilar y publicar automáticamente cuando decides lanzar una versión. ([doc 1](01-conceptos-basicos.md#16-qué-es-cicd-y-github-actions))

**Client ID** — Identificador público de tu OAuth App de GitHub. Se graba en la app al compilar. ([doc 2](02-preparar-el-proyecto.md#25--imprescindible-la-oauth-app-de-github-el-client-id))

**Clone (clonar)** — Descargar un repositorio completo, con todo su historial.

**Commit** — Una "foto" guardada del proyecto, con un mensaje que describe el cambio. ([doc 3](03-git-y-github.md#34-el-primer-commit))

**Conflicto** — Cuando git no puede juntar dos cambios automáticamente porque tocan las mismas líneas. Hay que resolverlo a mano. ([doc 11](11-problemas-frecuentes.md))

**Dependabot** — Robot de GitHub que propone actualizar dependencias mediante pull requests. ([doc 5](05-github-actions.md#58-mantener-los-workflows-al-día))

**Device flow (flujo de dispositivo)** — Forma de iniciar sesión con GitHub en la que la app muestra un código y la persona lo aprueba en el navegador. No necesita secretos dentro de la app.

**`.dmg`** — Imagen de disco de macOS; el formato habitual para distribuir apps de Mac.

**Endpoint** — Una URL a la que la app hace peticiones. El actualizador consulta un endpoint para saber si hay versión nueva. ([doc 8](08-actualizaciones-automaticas.md))

**`.exe` / NSIS** — Instalador de Windows. Tauri genera uno con NSIS (`…-setup.exe`). Es el que debe descargar la mayoría de la gente.

**Fetch / Pull** — `git fetch` descarga los cambios de GitHub sin aplicarlos; `git pull` los descarga **y** aplica.

**`.gitignore`** — Lista de archivos que git debe ignorar. ([doc 2](02-preparar-el-proyecto.md#21--imprescindible-arreglar-el-gitignore))

**Gatekeeper** — El sistema de macOS que bloquea apps no firmadas o no notarizadas. ([doc 7](07-avisos-de-seguridad-y-firma.md))

**GitHub Actions** — El servicio de GitHub que ejecuta workflows (robots) en ordenadores en la nube. ([doc 5](05-github-actions.md))

**`GITHUB_TOKEN`** — Token temporal que GitHub crea en cada ejecución de un workflow; caduca al terminar. No hay que configurarlo.

**Hotfix** — Arreglo urgente publicado como versión de parche. ([doc 9](09-lanzar-mejoras-dia-a-dia.md#96-arreglo-urgente-hotfix))

**Identifier** — El "DNI" interno de la app en `tauri.conf.json` (recomendado: `io.github.laura-alonso.simonides-md`). Identifica la app ante el sistema y da nombre a su configuración; no se debe cambiar tras publicar. ([doc 2, paso 2.9](02-preparar-el-proyecto.md#29--imprescindible-elegir-el-identifier-definitivo))

**Issue** — Un aviso de error o propuesta en la pestaña Issues de GitHub. ([doc 9](09-lanzar-mejoras-dia-a-dia.md#98-gestionar-avisos-de-errores-e-ideas-issues))

**Job** — Un conjunto de pasos de un workflow que se ejecuta en un runner. ([doc 5](05-github-actions.md))

**`latest.json`** — Archivo que describe la última versión para el actualizador. ([doc 8](08-actualizaciones-automaticas.md))

**Lockfile** — `pnpm-lock.yaml` y `Cargo.lock`: fijan las versiones exactas de todas las dependencias para que todos (tu Mac y el robot) instalen lo mismo. Siempre se suben a git.

**LTO** — *Link-Time Optimization*: optimización de Rust que hace el programa más pequeño y rápido a cambio de compilar más despacio. Activada en `[profile.release]`.

**`main`** — La rama principal del repositorio.

**Matrix (matriz)** — Ejecutar el mismo job con distintos valores (por ejemplo, distintos sistemas). ([doc 5](05-github-actions.md#la-matriz-tres-compilaciones-en-paralelo))

**Merge (fusionar)** — Juntar los cambios de una rama en otra. ([doc 9](09-lanzar-mejoras-dia-a-dia.md))

**`.msi`** — Otro formato de instalador de Windows, preferido en empresas.

**Notarización** — Proceso de Apple que escanea una app firmada y le pone un sello de confianza. Requiere cuenta de desarrollador de pago. ([doc 7](07-avisos-de-seguridad-y-firma.md))

**OAuth App** — Registro de tu aplicación en GitHub para poder pedir permisos a las usuarias. ([doc 2](02-preparar-el-proyecto.md#25--imprescindible-la-oauth-app-de-github-el-client-id))

**`origin`** — Nombre convencional del repositorio remoto principal (el de GitHub).

**`.p12`** — Archivo que contiene un certificado y su clave privada, protegido con contraseña. ([doc 7](07-avisos-de-seguridad-y-firma.md))

**PATH** — Lista de carpetas donde la terminal busca los programas. Si un comando "no se encuentra", suele faltar en el PATH.

**Plugin (Tauri)** — Módulo opcional que añade capacidades a la app (actualizar, reiniciar, abrir enlaces…). ([doc 8](08-actualizaciones-automaticas.md))

**Pre-release** — Versión de prueba (`0.4.0-beta.1`) que no se ofrece como "latest". ([doc 10](10-versiones-y-changelog.md))

**Producción** — El entorno "real" donde la gente usa la app; en una app de escritorio, los instaladores publicados. ([doc 1](01-conceptos-basicos.md))

**Pull request (PR)** — Propuesta de fusionar una rama en otra, con comprobaciones automáticas y espacio para comentar. ([doc 9](09-lanzar-mejoras-dia-a-dia.md))

**Push** — Subir commits (o etiquetas) a GitHub.

**Release** — Página de GitHub con una versión concreta y sus instaladores. ([doc 1](01-conceptos-basicos.md#15-qué-es-una-release-de-github))

**Remote (remoto)** — Una copia del repositorio en otro sitio (GitHub). Ver `origin`.

**Repositorio (repo)** — Un proyecto gestionado con git, con todo su historial.

**Ruleset** — Reglas de GitHub para proteger ramas (por ejemplo, exigir PR y comprobaciones en verde). ([doc 9](09-lanzar-mejoras-dia-a-dia.md#97-proteger-la-rama-main))

**Runner** — El ordenador virtual en el que GitHub ejecuta un job. ([doc 5](05-github-actions.md))

**Secret (secreto)** — Valor confidencial guardado en GitHub (claves, contraseñas) que los workflows pueden usar sin que aparezca en el código ni en los registros. ([doc 5](05-github-actions.md#53-guardar-el-client-id-en-github))

**SemVer** — Versionado semántico: `MAYOR.MENOR.PARCHE`. ([doc 10](10-versiones-y-changelog.md))

**SmartScreen** — El sistema de Windows que avisa de programas descargados poco conocidos. ([doc 7](07-avisos-de-seguridad-y-firma.md#73-qué-verá-la-gente-en-windows-sin-firma))

**Squash and merge** — Fusionar un PR juntando todos sus commits en uno. ([doc 9](09-lanzar-mejoras-dia-a-dia.md))

**Staging** — La zona intermedia donde `git add` coloca los cambios antes del commit.

**Tag (etiqueta)** — Nombre fijo que apunta a un commit, como `v0.2.0`. Subir una etiqueta dispara la publicación. ([doc 6](06-tu-primera-version.md#64-paso-3--crear-la-etiqueta))

**Target** — El sistema y procesador para el que se compila (`aarch64-apple-darwin`, `x86_64-pc-windows-msvc`…). ([doc 1](01-conceptos-basicos.md#13-compilar-para-cada-sistema))

**Tauri** — El framework que convierte la interfaz web (Svelte) + Rust en una app de escritorio pequeña.

**Updater (actualizador)** — Plugin de Tauri que comprueba e instala versiones nuevas. ([doc 8](08-actualizaciones-automaticas.md))

**Variable (de Actions)** — Valor **no** secreto guardado en la configuración del repo, accesible como `${{ vars.NOMBRE }}`. ([doc 5](05-github-actions.md#53-guardar-el-client-id-en-github))

**Vault** — En simonides-md, el repositorio de **notas** de cada usuaria (distinto del repositorio del **código** de la app).

**WebView** — El "navegador interno" del sistema que Tauri usa para mostrar la interfaz (WebKit en Mac, WebView2 en Windows).

**Workflow** — Un archivo `.yml` en `.github/workflows/` que describe un robot de GitHub Actions. ([doc 5](05-github-actions.md))

**YAML (`.yml`)** — Formato de los archivos de configuración de los workflows. La sangría con espacios es significativa.

---

<small>← [11. Problemas frecuentes](11-problemas-frecuentes.md) · [Índice](README.md)</small>

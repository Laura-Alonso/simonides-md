# 5. GitHub Actions: los robots que comprueban y publican

Aquí está el corazón de "cuando haga un cambio, que se implemente solo". Vamos a crear **dos robots** (*workflows*):

| Robot | Archivo | Cuándo se ejecuta | Qué hace |
|-------|---------|-------------------|----------|
| **Comprobaciones** | `.github/workflows/ci.yml` | Cada vez que subes cambios a `main` o abres un pull request | `pnpm check`, `pnpm test`, `cargo test`. Te avisa si algo se ha roto. |
| **Publicar versión** | `.github/workflows/release.yml` | Cuando subes una etiqueta `v0.2.0` (o lo lanzas a mano) | Compila para Mac (Apple + Intel) y Windows y crea una Release en borrador con los instaladores. |

---

## 5.1. Cómo funciona GitHub Actions (vocabulario mínimo)

- **Workflow**: un archivo `.yml` en `.github/workflows/`. GitHub los detecta solos.
- **Evento** (`on:`): lo que lo dispara (un push, un pull request, una etiqueta, un botón).
- **Job** (trabajo): un conjunto de pasos que se ejecuta en **un ordenador virtual nuevo y vacío** (*runner*). Al terminar, el ordenador se destruye.
- **Runner**: ese ordenador. `macos-latest` = un Mac, `windows-latest` = un PC con Windows, `ubuntu-latest` = Linux.
- **Step** (paso): un comando (`run:`) o una **acción** reutilizable (`uses:`), que es como un "paquete" de pasos que alguien ya ha escrito (por ejemplo, "instalar Node").
- **Matrix** (matriz): ejecutar el mismo job varias veces con valores distintos (aquí: una vez por sistema operativo).
- **Secrets y variables**: valores que guardas en la configuración del repositorio y que los workflows pueden leer sin que aparezcan en el código.

### Sobre YAML

Los `.yml` son archivos de configuración donde **la sangría (espacios al principio) importa**. Usa siempre **espacios, nunca tabuladores**, y respeta la alineación de las plantillas. Un espacio de más o de menos rompe el archivo.

---

## 5.2. Instalar los workflows

Desde la carpeta del proyecto:

```bash
mkdir -p .github/workflows
cp docs/publicacion/plantillas/ci.yml .github/workflows/ci.yml
cp docs/publicacion/plantillas/release.yml .github/workflows/release.yml
```

Todavía **no** hagas commit: primero configuramos la variable del Client ID (paso 5.3) para que la primera ejecución ya funcione.

---

## 5.3. Guardar el Client ID en GitHub

El robot necesita el Client ID de tu OAuth App ([doc 2, paso 2.5](02-preparar-el-proyecto.md#25--imprescindible-la-oauth-app-de-github-el-client-id)) para grabarlo dentro de la app.

### Opción A — desde la terminal

```bash
gh variable set SIMONIDESMD_GITHUB_CLIENT_ID --body "<tu-client-id>"
```

### Opción B — desde la web

1. En tu repo: **Settings → Secrets and variables → Actions**.
2. Pestaña **Variables** → **New repository variable**.
3. **Name**: `SIMONIDESMD_GITHUB_CLIENT_ID` · **Value**: tu Client ID.
4. **Add variable**.

> [!NOTE]
> **Variable vs. secreto**: los *secrets* se ocultan en los registros y no se pueden volver a leer; las *variables* son visibles. Como el Client ID no es secreto ([2.5](02-preparar-el-proyecto.md#25--imprescindible-la-oauth-app-de-github-el-client-id)), usamos una variable. En el workflow se lee como `${{ vars.SIMONIDESMD_GITHUB_CLIENT_ID }}`. Para lo que **sí** es secreto (claves de firma, [doc 7](07-avisos-de-seguridad-y-firma.md) y [doc 8](08-actualizaciones-automaticas.md)) usaremos *secrets*: `${{ secrets.NOMBRE }}`.

---

## 5.4. Subir los workflows

```bash
git add .github
git commit -m "Añade workflows de comprobaciones y publicación"
git push
```

Ahora ve a tu repo en GitHub → pestaña **Actions**. Verás el workflow **"Comprobaciones"** ejecutándose (un círculo amarillo girando). Haz clic para ver los pasos en directo.

- ✅ verde = todo bien.
- ❌ rojo = algo ha fallado. Haz clic en el paso rojo para ver el error. Mira [Problemas frecuentes](11-problemas-frecuentes.md).

El primer run tarda más (~10–15 min) porque compila todo Rust desde cero. Los siguientes usan la caché y tardan bastante menos.

El workflow **"Publicar versión"** no se ejecuta todavía: espera a una etiqueta. Lo usaremos en el [documento 6](06-tu-primera-version.md).

---

## 5.5. El workflow de comprobaciones, explicado

Archivo: [`plantillas/ci.yml`](plantillas/ci.yml).

```yaml
name: Comprobaciones
```
El nombre que verás en la pestaña Actions.

```yaml
on:
  push:
    branches: [main]
  pull_request:
```
**Cuándo**: cuando se sube algo a `main` y cuando se abre o actualiza un pull request (los veremos en el [doc 9](09-lanzar-mejoras-dia-a-dia.md)).

```yaml
concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true
```
Si subes dos cambios seguidos a la misma rama, cancela la comprobación del primero (ya no sirve) y ahorra tiempo.

```yaml
jobs:
  comprobar:
    runs-on: macos-latest
```
Un solo job, en un Mac. Usamos Mac porque es tu sistema y porque en Linux Tauri necesita instalar librerías extra.

Luego vienen los pasos:

| Paso | Qué hace | Equivale en tu Mac a… |
|------|----------|----------------------|
| `actions/checkout@v4` | Descarga tu código en el runner | (ya lo tienes) |
| `pnpm/action-setup@v4` con `version: 12` | Instala pnpm 12 | `pnpm` (ya instalado) |
| `actions/setup-node@v4` con `node-version: 24` y `cache: pnpm` | Instala Node 24 y guarda los paquetes descargados para la próxima vez | `node` (ya instalado) |
| `dtolnay/rust-toolchain@stable` | Instala Rust estable | `rustup` de Homebrew |
| `swatinem/rust-cache@v2` | Guarda `src-tauri/target` entre ejecuciones (acelera mucho) | tu `target/` local |
| `pnpm install --frozen-lockfile` | Instala dependencias **exactamente** como dice `pnpm-lock.yaml`; falla si el lockfile no está al día | `pnpm install` |
| `pnpm check` | Comprueba tipos TypeScript/Svelte | igual |
| `pnpm test` | Tests de Vitest | igual |
| `pnpm build` | Genera `build/` (Rust lo necesita para compilar) | igual |
| `cargo test` en `src-tauri` | Tests de Rust | igual |

> [!TIP]
> **La regla de oro**: si `pnpm check`, `pnpm test`, `pnpm build` y `cargo test` pasan en tu Mac, casi seguro que pasan en el robot. Ejecútalos antes de subir cambios importantes.

---

## 5.6. El workflow de publicación, explicado

Archivo: [`plantillas/release.yml`](plantillas/release.yml).

### Cuándo se ejecuta

```yaml
on:
  push:
    tags:
      - "v*"
  workflow_dispatch:
```

- Al subir cualquier etiqueta que empiece por `v` (`v0.1.0`, `v1.2.3`…).
- `workflow_dispatch` añade un botón **"Run workflow"** en la pestaña Actions para lanzarlo a mano. En ese caso, la etiqueta se crea sola con la versión de `package.json`.

### Permisos

```yaml
permissions:
  contents: write
```

Por seguridad, los robots solo pueden leer el repositorio por defecto. Este necesita **escribir** para crear la Release y subir los instaladores.

### La matriz: tres compilaciones en paralelo

```yaml
strategy:
  fail-fast: false
  matrix:
    include:
      - nombre: macOS Apple (M1/M2/M3/M4)
        platform: macos-latest
        args: "--target aarch64-apple-darwin"
      - nombre: macOS Intel
        platform: macos-latest
        args: "--target x86_64-apple-darwin"
      - nombre: Windows
        platform: windows-latest
        args: ""
runs-on: ${{ matrix.platform }}
```

GitHub arranca **tres ordenadores a la vez**: dos Mac (uno compila para chip Apple y otro para Intel) y un Windows. `${{ matrix.platform }}` se sustituye en cada uno por su valor. `fail-fast: false` significa que si uno falla, los otros terminan igualmente.

> [!NOTE]
> **¿Quitar Intel?** Los Mac Intel son cada vez más raros (Apple dejó de venderlos en 2023). Si quieres que la publicación sea más rápida, puedes borrar el bloque de "macOS Intel". Las personas con Mac Intel no tendrían versión.

### Comprobar que la versión cuadra

```yaml
- name: Comprobar que la versión coincide con la etiqueta
  if: startsWith(github.ref, 'refs/tags/')
  ...
```

Si subes la etiqueta `v0.3.0` pero olvidaste cambiar `package.json` (que dice `0.2.0`), este paso **detiene** la publicación con un mensaje claro. Te evita publicar una versión con el número mal.

### Los pasos de instalación

Igual que en el workflow de comprobaciones. La única diferencia: en Mac se instalan dos *targets* de Rust (Apple e Intel).

### La acción de Tauri

```yaml
- uses: tauri-apps/tauri-action@v0
  env:
    GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
    SIMONIDESMD_GITHUB_CLIENT_ID: ${{ vars.SIMONIDESMD_GITHUB_CLIENT_ID }}
  with:
    tagName: v__VERSION__
    releaseName: "simonides-md v__VERSION__"
    releaseBody: |
      ...
    releaseDraft: true
    prerelease: false
    args: ${{ matrix.args }}
```

`tauri-action` es la acción oficial de Tauri. Hace por ti:

1. `pnpm tauri build` con los `args` de la matriz.
2. Busca una Release con la etiqueta `v<versión>`; si no existe, la crea.
3. Sube los instaladores generados a esa Release.

Detalles:

- `GITHUB_TOKEN`: un token temporal que GitHub crea automáticamente en cada ejecución. **No tienes que configurarlo.** Caduca al terminar.
- `SIMONIDESMD_GITHUB_CLIENT_ID`: la variable del paso 5.3. Así queda grabada en la app.
- `__VERSION__`: tauri-action lo sustituye por la versión de la app.
- `releaseBody`: el texto inicial de la Release. Lo editarás antes de publicar.
- `releaseDraft: true`: la Release se crea como **borrador** (solo tú la ves). Así puedes revisar y escribir las novedades antes de que llegue a nadie. **Muy recomendable.**
- Las líneas comentadas (`# TAURI_SIGNING_…`, `# APPLE_…`) son para el [doc 8](08-actualizaciones-automaticas.md) y el [doc 7](07-avisos-de-seguridad-y-firma.md). De momento, déjalas comentadas.

### Qué archivos sube

| Archivo | Para |
|---------|------|
| `simonides-md_0.1.0_aarch64.dmg` | Mac con chip Apple |
| `simonides-md_0.1.0_x64.dmg` | Mac Intel |
| `simonides-md_aarch64.app.tar.gz` / `simonides-md_x64.app.tar.gz` | La app comprimida (la usa el actualizador, [doc 8](08-actualizaciones-automaticas.md)) |
| `simonides-md_0.1.0_x64-setup.exe` | Windows (instalador normal, **el que debe descargar la gente**) |
| `simonides-md_0.1.0_x64_en-US.msi` | Windows (instalador MSI, para empresas) |

---

## 5.7. Cuánto cuesta

- **Repositorio público**: GitHub Actions es **gratis e ilimitado** en los runners estándar. 🎉
- **Repositorio privado**: 2.000 minutos/mes gratis, pero los minutos de **macOS cuentan ×10** y los de Windows ×2. Una publicación (2 Mac + 1 Windows, ~15 min cada uno) puede consumir 300–400 minutos "equivalentes", y cada ejecución de comprobaciones en Mac ~50–150. Se agotan rápido. Otro motivo para el repo público ([3.5](03-git-y-github.md#35-repositorio-público-o-privado)).

Puedes ver el consumo en **github.com → tu foto → Settings → Billing and plans**.

---

## 5.8. Mantener los workflows al día

Las acciones (`actions/checkout@v4`, `pnpm/action-setup@v4`…) llevan un número de versión. De vez en cuando sale una mayor (`@v5`) y GitHub muestra avisos amarillos ("Node.js 20 actions are deprecated…") en las ejecuciones. Cuando veas esos avisos, cambia el número en los `.yml`.

Para que te avise un robot automáticamente, puedes activar **Dependabot**: crea `.github/dependabot.yml` con:

```yaml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: monthly
```

Dependabot abrirá pull requests proponiendo las actualizaciones; solo tendrás que revisarlas y fusionarlas ([doc 9](09-lanzar-mejoras-dia-a-dia.md)).

> [!CAUTION]
> No actives Dependabot para `npm` o `cargo` sin pensarlo: en este proyecto `tauri` (Rust) y `@tauri-apps/api` (npm) deben subir de versión **juntos** (lo dice `CLAUDE.md`), y Dependabot los propondría por separado.

---

## ✅ Lista de comprobación

- [ ] `.github/workflows/ci.yml` y `.github/workflows/release.yml` copiados
- [ ] Variable `SIMONIDESMD_GITHUB_CLIENT_ID` creada en GitHub
- [ ] Commit y push hechos
- [ ] La pestaña **Actions** muestra "Comprobaciones" en verde ✅

---

<small>← [4. Compilar en tu Mac](04-compilar-en-tu-mac.md) · [Índice](README.md) · [6. Tu primera versión publicada](06-tu-primera-version.md) →</small>

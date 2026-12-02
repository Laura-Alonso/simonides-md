# 9. Lanzar mejoras día a día

Ya tienes la app publicada. Este documento describe **la rutina**: cómo trabajar en una mejora, cómo comprobar que no rompe nada, y cómo hacerla llegar a la gente. Es el documento que más vas a releer.

---

## 9.1. La idea principal: `main` siempre está lista

La rama `main` debe contener **siempre** código que funciona y que podrías publicar en cualquier momento. Las mejoras a medias viven en **otras ramas** hasta que están terminadas.

```mermaid
gitGraph
    commit id: "v0.1.0" tag: "v0.1.0"
    branch busqueda
    commit id: "Añade índice"
    commit id: "Añade cuadro de búsqueda"
    checkout main
    branch arreglo-scroll
    commit id: "Corrige scroll del TOC"
    checkout main
    merge arreglo-scroll
    merge busqueda
    commit id: "Versión 0.2.0" tag: "v0.2.0"
```

En el dibujo: desde la `v0.1.0` se abren dos ramas (una función nueva y un arreglo), se trabajan por separado, se **fusionan** (*merge*) en `main` cuando están listas, y luego se publica la `v0.2.0` con ambas.

---

## 9.2. Dos formas de trabajar

### Forma sencilla: todo en `main`

Mientras trabajes sola y estés empezando, puedes hacer commits directamente en `main`:

```bash
# ...editas, pruebas con pnpm tauri dev...
git add -A
git commit -m "Corrige el scroll del índice"
git push
```

El robot de **Comprobaciones** se ejecuta con cada push y te avisa (por email y con ❌ en GitHub) si algo se rompe.

**Inconveniente**: si subes algo roto, `main` queda rota hasta que lo arreglas, y no puedes publicar mientras tanto.

### Forma recomendada: ramas y pull requests

Cada mejora en su rama. Cuando está lista, abres un **pull request** (PR): una propuesta de "fusionar esta rama en `main`". GitHub ejecuta las comprobaciones **sobre el PR** y solo fusionas si está en verde. `main` nunca se rompe.

Es lo que se usa en casi todos los proyectos y te prepara para cuando alguien más quiera contribuir. El resto del documento usa esta forma.

---

## 9.3. El ciclo de una mejora, paso a paso

### 1. Partir de `main` actualizada

```bash
git switch main
git pull
```

`git pull` trae lo último de GitHub (por ejemplo, si fusionaste un PR desde la web).

### 2. Crear una rama

```bash
git switch -c busqueda-texto
```

El nombre: corto, en minúsculas, con guiones, que diga de qué va: `busqueda-texto`, `arreglo-scroll-toc`, `atajo-quick-open`.

### 3. Trabajar

Edita, prueba con `pnpm tauri dev`, y haz commits a menudo (cada vez que algo funcione):

```bash
git add -A
git commit -m "Añade índice de texto completo en Rust"
# ...más cambios...
git commit -am "Añade cuadro de búsqueda en la barra lateral"
```

(`-am` = `add` + `commit` de archivos que git ya conocía. Para archivos **nuevos** necesitas `git add` primero.)

### 4. Comprobar en local

Antes de subir, lo mismo que hará el robot:

```bash
pnpm check && pnpm test && pnpm build && (cd src-tauri && cargo test)
```

Los `&&` hacen que se detenga en el primero que falle.

### 5. Subir la rama

```bash
git push -u origin busqueda-texto
```

`-u` solo hace falta la primera vez; después basta `git push`.

### 6. Abrir el pull request

```bash
gh pr create --fill
```

`--fill` usa los mensajes de los commits como título y descripción. O, por la web: al entrar en el repo verás un aviso amarillo "busqueda-texto had recent pushes" con el botón **Compare & pull request**.

En la descripción del PR explica **qué** cambia y **por qué**. Si arregla un *issue* (un aviso de error que alguien abrió), escribe `Closes #12` (con el número del issue) y se cerrará solo al fusionar.

### 7. Esperar las comprobaciones

En la página del PR, abajo, verás **"Comprobaciones / Tipos y tests"** ejecutándose. Si sale ❌:

- Haz clic en **Details** para ver el error.
- Arréglalo en tu rama, `git commit` y `git push`. El PR se actualiza y las comprobaciones se repiten solas.

### 8. Fusionar

Con todo en verde, en la página del PR: flecha junto al botón verde → **Squash and merge** → **Confirm**.

*Squash* junta todos los commits de la rama en **uno solo** en `main`, con el título del PR. Así el historial de `main` queda limpio: un commit por mejora.

### 9. Volver a `main` y limpiar

```bash
git switch main
git pull
git branch -d busqueda-texto
```

(Si activaste "Automatically delete head branches" en el [paso 3.10](03-git-y-github.md#310-ajustes-útiles-del-repositorio-en-github), la rama de GitHub ya se ha borrado sola.)

> [!TIP]
> `git branch -d` puede quejarse de que la rama "no está fusionada" tras un *squash*. Es normal (el commit de `main` es otro). Si estás segura de que se fusionó, usa `git branch -D busqueda-texto` (D mayúscula).

---

## 9.4. ¿Cuándo publicar una versión?

No hace falta publicar con cada PR. Algunas pautas:

- **Arreglo de un fallo molesto** → publica pronto (versión de parche: `0.2.1`).
- **Función nueva** → cuando esté terminada y probada, sola o junto con otras (`0.3.0`).
- **Ritmo razonable**: cada pocas semanas, o cuando haya algo que merezca la pena. Demasiadas actualizaciones cansan; muy pocas hacen que la app parezca abandonada.

---

## 9.5. Publicar una versión (la rutina)

Esta es la secuencia completa. Detalles sobre el número de versión en el [doc 10](10-versiones-y-changelog.md).

```bash
# 1. main al día
git switch main
git pull

# 2. Subir el número de versión (ejemplo: de 0.1.0 a 0.2.0)
pnpm version 0.2.0 --no-git-tag-version
#    y editar a mano  src-tauri/Cargo.toml  →  version = "0.2.0"
(cd src-tauri && cargo check)   # actualiza Cargo.lock con la nueva versión

# 3. Anotar los cambios en CHANGELOG.md (doc 10)

# 4. Commit de la versión
git add -A
git commit -m "Versión 0.2.0"
git push

# 5. Etiqueta → dispara la publicación
git tag v0.2.0
git push origin v0.2.0
```

Luego, en GitHub:

6. **Actions** → espera a que "Publicar versión" termine en verde (~15–20 min).
7. **Releases** → abre el borrador **simonides-md v0.2.0**.
8. Descarga el instalador de tu sistema y **pruébalo**.
9. **Edit** → pega las novedades del `CHANGELOG.md`, cambia `X.Y.Z` por `0.2.0` en la tabla → **Publish release**.
10. Si activaste el [actualizador](08-actualizaciones-automaticas.md), en cuanto alguien abra la app le saldrá el aviso.

> [!NOTE]
> ¿Haces el cambio de versión en una rama con PR, o directamente en `main`? Para un cambio tan pequeño, directamente en `main` está bien… salvo que hayas protegido la rama ([9.7](#97-proteger-la-rama-main)). En ese caso: rama `version-0.2.0`, PR, fusionar, y después `git switch main && git pull && git tag v0.2.0 && git push origin v0.2.0`.

---

## 9.6. Arreglo urgente (*hotfix*)

Has publicado la `0.2.0` y alguien te dice que se cierra al abrir una nota con tablas. Procedimiento:

1. Rama desde `main`: `git switch -c arreglo-tablas`.
2. Arregla, prueba, **añade un test** si es posible (`src/lib/markdown/render.test.ts`) para que no vuelva a pasar.
3. PR → verde → fusionar.
4. Publica la **`0.2.1`** (versión de parche) con la rutina del [9.5](#95-publicar-una-versión-la-rutina).

**Nunca** modifiques ni reutilices la `0.2.0` ya publicada.

---

## 9.7. Proteger la rama `main`

Una vez te sientas cómoda con los PR, impide que se pueda subir a `main` código sin pasar las comprobaciones:

1. Repo → **Settings → Rules → Rulesets → New ruleset → New branch ruleset**.
2. **Ruleset name**: `Proteger main`. **Enforcement status**: *Active*.
3. **Target branches → Add target → Include default branch**.
4. Marca:
   - ✅ **Restrict deletions**
   - ✅ **Block force pushes**
   - ✅ **Require a pull request before merging** (con *Required approvals* = **0**, porque trabajas sola y GitHub no deja aprobar tus propios PR)
   - ✅ **Require status checks to pass** → **Add checks** → busca y añade **"Tipos y tests"** (aparece cuando el workflow de comprobaciones se ha ejecutado al menos una vez).
5. **Create**.

Desde ese momento, `git push` directamente a `main` será rechazado: todo pasará por PR. Las **etiquetas** (`git push origin v0.2.0`) siguen funcionando.

> [!TIP]
> Si en algún momento necesitas saltártelo (emergencia), en el ruleset puedes añadirte en **Bypass list** como administradora. Úsalo con moderación.

---

## 9.8. Gestionar avisos de errores e ideas (Issues)

La pestaña **Issues** del repo es donde la gente (y tú) apunta errores e ideas.

- Cuando alguien reporte un error, pídele: versión de simonides-md, sistema (Mac/Windows y versión), pasos para reproducirlo, y si puede, una captura.
- Usa **etiquetas** (*labels*): `bug`, `enhancement`, `question`…
- Enlaza los PR con `Closes #número`.
- Para tus propias ideas pendientes (las de "Not built yet" de `CLAUDE.md`: búsqueda, quick-open, backlinks…), puedes crear un issue por cada una: así tienes una lista visible y ordenada.

---

## 9.9. Trabajar con Claude Code en este flujo

Claude Code puede encargarse de buena parte de la rutina. Algunas peticiones útiles:

- "Crea una rama para añadir backlinks y empieza a implementarlos."
- "Ejecuta las comprobaciones locales del doc 9.3 paso 4 y arregla lo que falle."
- "Prepara la versión 0.3.0 siguiendo docs/publicacion/09-lanzar-mejoras-dia-a-dia.md, paso 9.5, y actualiza el CHANGELOG con los commits desde v0.2.0." (Revisa siempre lo que propone antes de crear la etiqueta.)
- Escribir **`/ship`** en Claude Code hace commit, push, abre el PR, lo revisa y vigila las comprobaciones hasta que lo fusiones tú.

---

## 9.10. Chuleta del ciclo completo

```mermaid
flowchart TD
    A[git switch main<br/>git pull] --> B[git switch -c mi-mejora]
    B --> C[Editar y probar<br/>pnpm tauri dev]
    C --> D[git commit]
    D --> C
    D --> E[Comprobaciones locales<br/>check · test · build · cargo test]
    E --> F[git push -u origin mi-mejora<br/>gh pr create --fill]
    F --> G{¿CI en verde?}
    G -- No --> C
    G -- Sí --> H[Squash and merge]
    H --> I{¿Publicar ya?}
    I -- No --> A
    I -- Sí --> J[Subir versión + CHANGELOG<br/>commit + push]
    J --> K[git tag vX.Y.Z<br/>git push origin vX.Y.Z]
    K --> L[Esperar Actions → probar borrador → Publish]
    L --> A
```

---

<small>← [8. Actualizaciones automáticas](08-actualizaciones-automaticas.md) · [Índice](README.md) · [10. Versiones y registro de cambios](10-versiones-y-changelog.md) →</small>

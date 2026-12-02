# 10. Versiones y registro de cambios

Cada versión publicada lleva un **número** y una **lista de cambios**. Este documento explica qué número poner, dónde cambiarlo y cómo llevar el registro.

---

## 10.1. Versionado semántico (SemVer)

El formato es **`MAYOR.MENOR.PARCHE`**, por ejemplo `1.4.2`.

| Parte | Cuándo se sube | Ejemplo en simonides-md |
|-------|----------------|---------------------|
| **PARCHE** (`1.4.2` → `1.4.3`) | Solo arreglos de errores; nada nuevo | "El índice ya no salta al hacer scroll" |
| **MENOR** (`1.4.2` → `1.5.0`) | Funciones nuevas que no rompen nada | "Añade búsqueda de texto completo" |
| **MAYOR** (`1.4.2` → `2.0.0`) | Cambios que **rompen** algo de lo anterior | "Cambia el formato del vault: hay que migrar las notas" |

Reglas:

- Al subir una parte, las de la **derecha vuelven a 0**: `1.4.2` → `1.5.0` (no `1.5.2`), `1.5.3` → `2.0.0`.
- Los números **no son decimales**: después de `0.9.0` viene `0.10.0`, no `1.0.0`.
- Un número publicado **no se reutiliza nunca**.

### La etapa `0.x`

Mientras la versión empiece por `0.`, se entiende que la app está "en desarrollo" y puede cambiar mucho. En esa etapa se suele usar:

- `0.MENOR.0` para funciones nuevas **y** cambios importantes.
- `0.x.PARCHE` para arreglos.

**¿Cuándo pasar a `1.0.0`?** Cuando consideres que la app es estable y completa para el uso diario (por ejemplo, cuando tenga búsqueda, quick-open y backlinks, y lleve un tiempo sin errores graves). Es una decisión simbólica: tuya.

### Ejemplo de evolución

```
0.1.0  Primera versión pública
0.1.1  Arreglo: el login fallaba con cuentas con 2FA
0.2.0  Nuevo: búsqueda de texto completo
0.3.0  Nuevo: quick-open (⌘P) y backlinks
0.3.1  Arreglo: los backlinks no se actualizaban al renombrar
1.0.0  Versión estable
```

### Versiones de prueba (opcional)

Si quieres que unas pocas personas prueben algo antes de publicarlo para todos:

- Usa un sufijo: `0.4.0-beta.1`, `0.4.0-beta.2`…
- Etiqueta: `git tag v0.4.0-beta.1`.
- En el borrador de la Release marca **"Set as a pre-release"** (en lugar de "Set as the latest release") antes de publicar.
- Las *pre-releases* **no** aparecen en `releases/latest`, así que el [actualizador](08-actualizaciones-automaticas.md) no se las ofrece a todo el mundo. Las probadoras la descargan a mano.
- Cuando todo esté bien, publica `0.4.0` normal.

---

## 10.2. Dónde se cambia la versión

Si hiciste el [paso 2.2](02-preparar-el-proyecto.md#22--imprescindible-una-sola-fuente-para-el-número-de-versión), son **dos** archivos:

| Archivo | Cómo |
|---------|------|
| `package.json` | `pnpm version 0.2.0 --no-git-tag-version` (o editar `"version"` a mano) |
| `src-tauri/Cargo.toml` | Editar `version = "0.2.0"` a mano, y después `cd src-tauri && cargo check` para que se actualice `Cargo.lock` |

`tauri.conf.json` lee la versión de `package.json` automáticamente.

- `--no-git-tag-version` evita que `pnpm version` cree su propio commit y etiqueta (queremos hacerlo nosotras, con el formato de la guía).
- Atajos de `pnpm version`: `pnpm version patch --no-git-tag-version` (0.2.0 → 0.2.1), `minor` (0.2.0 → 0.3.0), `major` (0.2.0 → 1.0.0).

> [!IMPORTANT]
> La **etiqueta** debe coincidir con `package.json`: versión `0.2.0` → etiqueta `v0.2.0`. El workflow lo comprueba y se detiene si no ([doc 5](05-github-actions.md#comprobar-que-la-versión-cuadra)).

---

## 10.3. El registro de cambios (`CHANGELOG.md`)

Un archivo en la raíz del proyecto que lista, versión a versión, qué ha cambiado, **escrito para personas** (no para programadoras). Sirve para:

- Escribir las notas de cada Release (copias y pegas).
- Que quien use la app sepa qué hay de nuevo.
- Que tú recuerdes qué hiciste y cuándo.

### Formato recomendado ("Keep a Changelog")

Plantilla en [`plantillas/CHANGELOG.md`](plantillas/CHANGELOG.md). Cópiala a la raíz:

```bash
cp docs/publicacion/plantillas/CHANGELOG.md CHANGELOG.md
```

Estructura:

```markdown
## [Sin publicar]

### Añadido
- Búsqueda de texto completo en todas las notas.

### Corregido
- El índice ya no salta al hacer scroll.

## [0.1.0] - 2026-12-01

### Añadido
- Primera versión pública.
```

Categorías: **Añadido** (funciones nuevas), **Cambiado** (cambios en lo que ya existía), **Corregido** (errores arreglados), **Eliminado**, **Seguridad**.

### Cómo usarlo

1. Cada vez que fusionas una mejora, añade una línea en **`[Sin publicar]`**. (O, si se te olvida, al preparar la versión revisa los commits con `git log --oneline v0.1.0..HEAD`: lista todo lo hecho desde la `v0.1.0`.)
2. Al publicar, cambia `[Sin publicar]` por `[0.2.0] - AAAA-MM-DD` y crea un `[Sin publicar]` vacío encima.
3. Copia la sección de esa versión en las notas de la Release.

### Escribir buenas notas

- ✅ "Ahora puedes buscar texto en todas tus notas con ⌘⇧F."
- ❌ "Refactor del módulo search.rs y nuevo comando tauri."
- Habla de lo que **la persona nota**, no de cómo está hecho.
- Si hay algo que la gente debe hacer (por ejemplo, volver a iniciar sesión), ponlo **lo primero** y en negrita.

### Alternativa automática de GitHub

En el editor de la Release hay un botón **"Generate release notes"** que lista automáticamente los PR fusionados desde la versión anterior. Es un buen punto de partida, pero conviene reescribirlo en lenguaje de usuaria.

---

## 10.4. Resumen visual

```mermaid
flowchart LR
    A["¿Qué ha cambiado<br/>desde la última versión?"] --> B{¿Rompe algo?}
    B -- Sí --> M[MAYOR<br/>1.4.2 → 2.0.0]
    B -- No --> C{¿Hay algo nuevo?}
    C -- Sí --> N[MENOR<br/>1.4.2 → 1.5.0]
    C -- No, solo arreglos --> P[PARCHE<br/>1.4.2 → 1.4.3]
```

---

<small>← [9. Lanzar mejoras día a día](09-lanzar-mejoras-dia-a-dia.md) · [Índice](README.md) · [11. Problemas frecuentes](11-problemas-frecuentes.md) →</small>

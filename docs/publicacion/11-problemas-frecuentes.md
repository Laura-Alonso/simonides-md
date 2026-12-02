# 11. Problemas frecuentes

Organizado por **dónde** aparece el problema. Busca (⌘F) el texto del error que te sale.

> [!TIP]
> **Método general para cualquier error**:
> 1. Lee el mensaje entero, sobre todo las **últimas líneas** (ahí suele estar la causa).
> 2. Si es en GitHub Actions: haz clic en el job rojo → en el paso rojo → despliega y baja hasta el final.
> 3. Intenta reproducirlo en tu Mac con el mismo comando.
> 4. Copia el error y pregúntale a Claude Code, diciéndole en qué paso de esta guía estás.

---

## 11.1. Git en tu Mac

### `fatal: not a git repository`
Estás en una carpeta que no es el proyecto, o aún no hiciste `git init`. Ejecuta `cd ~/projects/simonides-md` y repite. Ver [doc 3](03-git-y-github.md).

### `Author identity unknown` / `Please tell me who you are`
Falta configurar nombre y email. Ver [paso 3.2](03-git-y-github.md#32-configurar-tu-identidad-en-git-una-sola-vez-en-la-vida).

### `! [rejected] main -> main (fetch first)` o `(non-fast-forward)`
GitHub tiene commits que tú no tienes (por ejemplo, fusionaste un PR o editaste un archivo en la web). Solución:

```bash
git pull
git push
```

Si `git pull` dice que hay **conflictos** (*CONFLICT*), abre los archivos indicados: verás bloques `<<<<<<<`, `=======`, `>>>>>>>`. Elige el texto correcto, borra esas marcas, y luego `git add -A && git commit` y `git push`.

### `push declined due to repository rule violations`
Has protegido `main` ([9.7](09-lanzar-mejoras-dia-a-dia.md#97-proteger-la-rama-main)) y estás intentando subir directamente. Crea una rama y abre un PR:

```bash
git switch -c mi-cambio
git push -u origin mi-cambio
gh pr create --fill
```

Si ya tenías commits en tu `main` local que no se pudieron subir, después de fusionar el PR haz `git switch main && git reset --hard origin/main` **solo si** estás segura de que todo está en el PR (esto descarta los commits locales de `main`).

### He hecho commit de algo que no debía (sin subirlo aún)
```bash
git reset --soft HEAD~1
```
Deshace el último commit pero **conserva** los cambios para que los corrijas.

### He subido un secreto (token, contraseña) a GitHub
1. **Invalida el secreto inmediatamente** (borra el token en GitHub → Settings → Developer settings → Tokens, cambia la contraseña…). Esto es lo importante: aunque lo borres del repo, ya puede haber sido copiado.
2. Bórralo del código y haz commit.
3. Pide ayuda para limpiar el historial si es necesario.

### Me he equivocado de etiqueta
```bash
git tag -d v0.2.0                  # borra en local
git push origin --delete v0.2.0    # borra en GitHub
```
Y borra la Release en borrador si se llegó a crear. Ver [6.11](06-tu-primera-version.md#611-si-hay-que-repetir-la-publicación).

---

## 11.2. Compilar en tu Mac

### `command not found: cargo` o `rustc`
Falta Rust en el PATH de esa terminal:
```bash
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
```
Para no tener que escribirlo siempre, añade esa línea al final de `~/.zshrc`.

### La app compilada dice "The GitHub client ID is not configured"
No pasaste `SIMONIDESMD_GITHUB_CLIENT_ID` al compilar. Ver [4.2](04-compilar-en-tu-mac.md#42-compilar).

### `A public key has been found, but no private key` / error al firmar el actualizador
Activaste `createUpdaterArtifacts` ([doc 8](08-actualizaciones-automaticas.md)) y la compilación local necesita la clave privada. Ver el aviso del [paso 8.6](08-actualizaciones-automaticas.md#86-activar-los-secretos-en-el-workflow).

### `failed to bundle project: error running bundle_dmg.sh`
Suele pasar si hay un `.dmg` montado de una compilación anterior. Expulsa los discos "simonides-md" en Finder y repite.

### Me he quedado sin espacio en disco
`src-tauri/target` crece mucho. Ver [4.8](04-compilar-en-tu-mac.md#48-limpiar-espacio).

---

## 11.3. GitHub Actions: Comprobaciones

### `ERR_PNPM_OUTDATED_LOCKFILE` / `Cannot install with "frozen-lockfile"`
Cambiaste `package.json` pero no subiste el `pnpm-lock.yaml` actualizado. En tu Mac:
```bash
pnpm install
git add pnpm-lock.yaml
git commit -m "Actualiza pnpm-lock.yaml"
git push
```

### Falla `pnpm check` o `pnpm test` en el robot pero en tu Mac pasa
- ¿Subiste todos los archivos? `git status` debe estar limpio. Un archivo nuevo sin `git add` existe en tu Mac pero no en GitHub.
- Diferencia de mayúsculas en nombres de archivo: macOS no distingue `Editor.svelte` de `editor.svelte`, Linux/GitHub sí. Revisa los `import`.

### Falla `cargo test` con `frontendDist ... doesn't exist` o similar
Rust necesita `build/` para compilar. El workflow ya ejecuta `pnpm build` antes; si lo has modificado, asegúrate de que ese paso sigue ahí.

### Falla un test de Rust que usa el llavero (keyring)
Los runners no tienen una sesión de usuario normal con llavero. Si en el futuro añades tests que toquen el llavero, márcalos con `#[ignore]` o evita usarlos en tests.

### Avisos amarillos "Node.js XX actions are deprecated"
No es un error. Toca actualizar las versiones de las acciones (`@v4` → `@v5`…). Ver [5.8](05-github-actions.md#58-mantener-los-workflows-al-día).

---

## 11.4. GitHub Actions: Publicar versión

### `La etiqueta es v0.3.0 pero package.json dice v0.2.0`
Olvidaste subir la versión antes de etiquetar. Borra la etiqueta ([11.1](#me-he-equivocado-de-etiqueta)), sube la versión ([10.2](10-versiones-y-changelog.md#102-dónde-se-cambia-la-versión)), commit, push, y vuelve a etiquetar.

### `Resource not accessible by integration` / error 403 al crear la Release
Falta el permiso de escritura. Comprueba que `release.yml` tiene:
```yaml
permissions:
  contents: write
```
Y en **Settings → Actions → General → Workflow permissions**, que no esté bloqueado (debe permitir "Read and write" o al menos no impedir el `permissions:` del archivo).

### El workflow no se ejecuta al subir la etiqueta
- ¿Subiste la etiqueta? `git push` normal no las sube: `git push origin v0.2.0`.
- ¿Empieza por `v`? `0.2.0` sin `v` no dispara nada.
- ¿Está `release.yml` en `.github/workflows/` y subido a `main`?

### Se crean dos Releases en borrador para la misma versión
Puede pasar si los jobs terminan a la vez. Borra la que tenga menos archivos y, si faltan *assets* en la otra, vuelve a lanzar el job que falta (**Re-run jobs**).

### La app publicada no deja iniciar sesión: "client ID is not configured"
La variable `SIMONIDESMD_GITHUB_CLIENT_ID` no existe en el repo o tiene otro nombre. Ver [5.3](05-github-actions.md#53-guardar-el-client-id-en-github). Después hay que **volver a compilar** (repetir la publicación), porque el valor se graba al compilar.

### Falla solo el job de Windows
Mira el error concreto. Causas habituales:
- Rutas con `/` vs `\`: el código Rust del proyecto usa rutas relativas con `/` (bien), pero si añades código que construya rutas a mano, usa `Path::join`.
- Alguna dependencia de Rust que no compila en Windows.

### Falla la notarización de Apple
Solo si configuraste la firma de pago ([7.6](07-avisos-de-seguridad-y-firma.md#76-cómo-firmar-en-macos-con-cuenta-de-desarrollador-resumen)). Revisa que los secretos `APPLE_*` estén bien copiados (sin espacios extra) y que la contraseña sea una **contraseña de aplicación**, no la de tu Apple ID.

---

## 11.5. La app instalada

### macOS: "simonides-md está dañado y no se puede abrir"
Ver [7.2, caso B](07-avisos-de-seguridad-y-firma.md#si-sale-está-dañado-caso-b) y activa la firma ad-hoc ([7.4](07-avisos-de-seguridad-y-firma.md#74-gratis-firma-ad-hoc-en-macos-recomendado)).

### macOS: "Apple no puede comprobar si contiene software malicioso"
Normal sin firma. Ver [7.2](07-avisos-de-seguridad-y-firma.md#72-qué-verá-la-gente-en-macos-sin-firma).

### Windows: "Windows protegió su PC"
Normal sin firma. Ver [7.3](07-avisos-de-seguridad-y-firma.md#73-qué-verá-la-gente-en-windows-sin-firma).

### La app no avisa de las actualizaciones
- ¿La versión instalada ya tenía el actualizador? Las versiones anteriores a activarlo nunca avisarán ([doc 8](08-actualizaciones-automaticas.md)).
- ¿Publicaste la Release (no está en borrador)? ¿Está marcada como *latest* y no como *pre-release*?
- ¿Hay un `latest.json` entre los *assets*? Si no, revisa los pasos [8.5](08-actualizaciones-automaticas.md#85-configurar-tauriconfjson) y [8.6](08-actualizaciones-automaticas.md#86-activar-los-secretos-en-el-workflow).
- ¿El repo es público?
- ¿La versión nueva es **mayor** que la instalada?

### La actualización falla con un error de firma
La clave pública dentro de la app no corresponde a la privada que firmó. ¿Generaste claves nuevas? Las apps instaladas con la clave antigua tendrán que reinstalarse a mano una vez. Por eso es vital la copia de seguridad de la clave ([8.2](08-actualizaciones-automaticas.md#82--generar-la-pareja-de-claves)).

### Al cerrar la ventana no pasa nada / errores de permisos
Probablemente `src-tauri/capabilities/default.json` no llegó a GitHub. Comprueba [2.1](02-preparar-el-proyecto.md#21--imprescindible-arreglar-el-gitignore) y que el archivo aparece en GitHub dentro de `src-tauri/capabilities/`.

---

<small>← [10. Versiones y registro de cambios](10-versiones-y-changelog.md) · [Índice](README.md) · [12. Glosario](12-glosario.md) →</small>

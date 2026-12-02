# 8. Actualizaciones automáticas

Sin este paso, cuando publiques la v0.2.0 la gente **no se enterará**: tendrían que volver a GitHub por iniciativa propia, descargarla e instalarla. Con el **actualizador de Tauri**, la app comprueba sola al arrancar si hay versión nueva, la descarga, la instala y se reinicia.

> [!NOTE]
> Este documento implica **cambios en el código** de la app (Rust y Svelte). Están descritos completos, pero si prefieres, pídele a Claude Code: "Implementa el actualizador siguiendo docs/publicacion/08-actualizaciones-automaticas.md". Lo que **solo puedes hacer tú** está marcado con 👤.

> [!IMPORTANT]
> **Hazlo cuanto antes**, idealmente **antes de la primera versión pública** o en la segunda. Las personas que instalen una versión **sin** actualizador nunca recibirán avisos: tendrán que actualizar a mano una vez para conseguirlo.

---

## 8.1. Cómo funciona

```mermaid
sequenceDiagram
    participant App as simonides-md instalada (v0.1.0)
    participant GH as GitHub Releases
    App->>GH: Al arrancar: descarga latest.json
    GH-->>App: {"version": "0.2.0", "platforms": {...}}
    Note over App: 0.2.0 > 0.1.0 → hay actualización
    App->>App: Muestra "Hay una versión nueva. ¿Actualizar?"
    App->>GH: Descarga simonides-md_aarch64.app.tar.gz + firma .sig
    Note over App: Comprueba la firma con la clave pública<br/>que lleva dentro
    App->>App: Instala y se reinicia en v0.2.0
```

Piezas:

1. **`latest.json`**: un archivo pequeño que `tauri-action` sube a cada Release, con la versión, las notas y la URL de descarga para cada sistema.
2. **Pareja de claves de firma del actualizador** (distinta de la firma de Apple/Windows del [doc 7](07-avisos-de-seguridad-y-firma.md), y **gratuita**):
   - **Clave privada** 🔒: solo la tienes tú (y GitHub como secreto). Firma cada actualización.
   - **Clave pública**: va dentro de la app. Sirve para verificar que la actualización la firmaste tú.

   Así, aunque alguien hackeara tu cuenta de GitHub y subiera un instalador malicioso, la app lo **rechazaría** por no tener una firma válida.
3. **El plugin `updater`** dentro de la app, que hace las comprobaciones.

> [!WARNING]
> El repositorio debe ser **público**: la app descarga `latest.json` de `github.com/<tu-usuario>/simonides-md/releases/latest/download/latest.json` sin iniciar sesión.

---

## 8.2. 👤 Generar la pareja de claves

En la terminal, desde la carpeta del proyecto:

```bash
pnpm tauri signer generate -w ~/.tauri/simonides-md.key
```

- Te pedirá una **contraseña**. Invéntate una fuerte y **guárdala en tu gestor de contraseñas** (o en el llavero).
- Crea dos archivos:
  - `~/.tauri/simonides-md.key` → la **privada** 🔒
  - `~/.tauri/simonides-md.key.pub` → la **pública**

Fíjate en que se guardan **fuera** del proyecto (`~/.tauri/`), así no hay riesgo de subirlas a git.

> [!CAUTION]
> **Haz copia de seguridad de la clave privada y su contraseña** (por ejemplo, en tu gestor de contraseñas como nota segura). Si la pierdes, **no podrás publicar más actualizaciones** para las apps ya instaladas: tendrías que generar claves nuevas y todo el mundo tendría que reinstalar a mano. Y si alguien la roba, podría firmar actualizaciones falsas.

---

## 8.3. 👤 Guardar la clave privada en GitHub

```bash
gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/simonides-md.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD
```

El segundo comando te pedirá que escribas la contraseña (no se verá al escribir).

O por la web: **Settings → Secrets and variables → Actions → Secrets → New repository secret**, con el **contenido** del archivo `simonides-md.key` (ábrelo con `cat ~/.tauri/simonides-md.key` y copia todo) y la contraseña.

---

## 8.4. Instalar los plugins

Necesitamos dos plugins de Tauri: `updater` (actualizar) y `process` (reiniciar la app).

```bash
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
pnpm tauri add updater
pnpm tauri add process
```

`tauri add` hace por ti:

- Añade el paquete de Rust en `src-tauri/Cargo.toml`.
- Añade el paquete de JavaScript (`@tauri-apps/plugin-updater`, `@tauri-apps/plugin-process`) en `package.json`.
- Registra el plugin en `src-tauri/src/lib.rs` (`.plugin(tauri_plugin_updater::Builder::new().build())`, etc.).
- Añade los permisos (`updater:default`, `process:default`) en `src-tauri/capabilities/default.json`.

Revisa con `git diff` que ha hecho esos cambios. Si alguno falta, añádelo a mano.

> [!NOTE]
> Recuerda la regla de `CLAUDE.md`: los paquetes de Tauri en Rust y npm deben ir en versiones compatibles. Si `pnpm install` se queja de versiones por la política de antigüedad mínima de pnpm, fija versiones compatibles con `tauri ~2.12`.

---

## 8.5. Configurar `tauri.conf.json`

Dos cambios.

**a)** Dentro de `"bundle"`, que se generen los archivos de actualización:

```json
"bundle": {
  "active": true,
  "targets": "all",
  "createUpdaterArtifacts": true,
  ...
}
```

**b)** Al final, al mismo nivel que `"app"` y `"bundle"`, añade `"plugins"`:

```json
"plugins": {
  "updater": {
    "pubkey": "PEGA_AQUÍ_EL_CONTENIDO_DE_simonides-md.key.pub",
    "endpoints": [
      "https://github.com/<tu-usuario>/simonides-md/releases/latest/download/latest.json"
    ],
    "windows": {
      "installMode": "passive"
    }
  }
}
```

- `pubkey`: el **contenido** (no la ruta) de `~/.tauri/simonides-md.key.pub`. Obtenlo con `cat ~/.tauri/simonides-md.key.pub`. Es una línea larga de letras y números. Es **pública**: no pasa nada por subirla.
- `endpoints`: dónde mirar. `releases/latest/download/…` siempre apunta a la última Release **publicada** (los borradores no cuentan, así que la gente no recibe nada hasta que pulses "Publish").
- `installMode: "passive"`: en Windows muestra una barra de progreso sin pedir clics.

---

## 8.6. Activar los secretos en el workflow

En `.github/workflows/release.yml`, **descomenta** (quita el `# ` del principio) estas dos líneas:

```yaml
          TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
          TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
```

Cuidado con la sangría: deben quedar alineadas con `SIMONIDESMD_GITHUB_CLIENT_ID`.

Con esto, `tauri-action` firmará los `.tar.gz` / instaladores y subirá `latest.json` a la Release.

> [!WARNING]
> Con `createUpdaterArtifacts: true`, **compilar en tu Mac** (`pnpm tauri build`, [doc 4](04-compilar-en-tu-mac.md)) también necesita la clave, o fallará al final. Para compilar en local:
> ```bash
> export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/simonides-md.key)"
> export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="tu-contraseña"
> SIMONIDESMD_GITHUB_CLIENT_ID=<tu-client-id> pnpm tauri build
> ```

---

## 8.7. El código en la app

La idea: al arrancar (cuando ya se ha cargado la vista principal), comprobar si hay actualización y, si la hay, mostrar un aviso con botón "Actualizar". Encaja bien con `svelte-sonner` (los *toasts* que ya usa el proyecto).

### a) Un módulo nuevo: `src/lib/updater.ts`

```ts
import { check } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { toast } from 'svelte-sonner';
import { t } from '$lib/i18n.svelte';
import { notes } from '$lib/notes.svelte';

/** Comprueba si hay versión nueva y ofrece instalarla. No lanza errores. */
export async function checkForUpdates() {
  try {
    const update = await check();
    if (!update) return;

    toast(t('update.available', { version: update.version }), {
      duration: Infinity,
      action: {
        label: t('update.install'),
        onClick: async () => {
          await notes.flush(); // guarda la nota abierta antes de reiniciar
          const id = toast.loading(t('update.downloading'));
          try {
            await update.downloadAndInstall();
            await relaunch();
          } catch (e) {
            toast.error(t('update.failed'), { id });
          }
        }
      }
    });
  } catch {
    // Sin conexión o GitHub no responde: no molestamos a la usuaria.
  }
}
```

### b) Los textos (en inglés **y** español, regla de `CLAUDE.md`)

En `src/lib/i18n.svelte.ts`, añade a `en`:

```ts
'update.available': 'simonides-md {version} is available',
'update.install': 'Update and restart',
'update.downloading': 'Downloading update…',
'update.failed': 'The update could not be installed',
```

y a `es`:

```ts
'update.available': 'Hay una versión nueva de simonides-md: {version}',
'update.install': 'Actualizar y reiniciar',
'update.downloading': 'Descargando actualización…',
'update.failed': 'No se ha podido instalar la actualización',
```

(`{version}` usa el mismo formato de parámetros que el resto de textos, como `'login.success': 'Logged in as {login}'`.)

### c) Llamarlo al arrancar

En el componente principal (por ejemplo, cuando `src/routes/+page.svelte` muestra `VaultView`, o en un `onMount`), llama una vez a:

```ts
import { checkForUpdates } from '$lib/updater';
// ...
onMount(() => { checkForUpdates(); });
```

> [!TIP]
> En modo desarrollo (`pnpm tauri dev`) la comprobación encontrará la última Release publicada y puede ofrecerte "actualizar" tu versión de desarrollo. Para evitarlo, envuelve la llamada con `if (!import.meta.env.DEV)`.

### d) (Opcional) Un botón "Buscar actualizaciones"

Puedes añadir una opción en el menú del avatar que llame a `checkForUpdates()` y, si no hay nada, muestre "Ya tienes la última versión". Recuerda añadir los textos en ambos idiomas.

---

## 8.8. Probarlo de verdad

El actualizador solo se puede probar con **dos versiones publicadas**:

1. Publica una versión **con** el actualizador, por ejemplo `v0.2.0` ([doc 6](06-tu-primera-version.md) y [doc 10](10-versiones-y-changelog.md)).
2. Instálala desde la Release.
3. Comprueba en la Release que entre los *assets* hay un **`latest.json`** y archivos **`.sig`**. Si no están, revisa los pasos 8.5 y 8.6.
4. Haz un cambio pequeño visible y publica `v0.2.1`.
5. Abre la `v0.2.0` instalada: debe aparecer el aviso "Hay una versión nueva de simonides-md: 0.2.1". Pulsa **Actualizar y reiniciar**.
6. Comprueba que se ha actualizado.

---

## 8.9. Notas importantes

- **Los borradores no llegan a nadie.** Solo cuando pulsas **Publish release** pasa a ser "latest" y la gente recibe el aviso. Por eso es tan útil el borrador: te da tiempo a probar.
- **Una versión rota publicada llega a todo el mundo.** Si pasa, publica rápidamente una versión de arreglo (`v0.2.2`); no "despubliques" (la gente que ya actualizó se quedaría sin camino).
- **Nunca bajes el número de versión.** El actualizador solo actualiza si la versión de `latest.json` es **mayor** que la instalada.
- **Las notas de la Release** se incluyen en `latest.json` (campo `notes`) y podrías mostrarlas en el aviso (`update.body`).

---

<small>← [7. Avisos de seguridad y firma de código](07-avisos-de-seguridad-y-firma.md) · [Índice](README.md) · [9. Lanzar mejoras día a día](09-lanzar-mejoras-dia-a-dia.md) →</small>

# 2. Preparar el proyecto

Antes de subir nada a GitHub hay que hacer unos retoques. Son pequeños, pero algunos son **imprescindibles** (si no, la app publicada no funcionará bien). Al final tienes una lista de comprobación.

> [!TIP]
> Todos estos cambios puedes hacerlos tú con un editor, o pedírselos a Claude Code: "Haz los cambios del documento 02-preparar-el-proyecto.md".

---

## 2.1. 🔴 Imprescindible: arreglar el `.gitignore`

### Qué es `.gitignore`

Es un archivo de texto en la raíz del proyecto que le dice a git **qué archivos no debe guardar nunca**: cosas que se regeneran solas (`node_modules`, `build`, `src-tauri/target`, que ocupa 5,5 GB en tu Mac) o cosas secretas (`.env`).

### El problema

Tu `.gitignore` actual tiene esta línea:

```
default.json
```

Sin una barra delante, git interpreta "**cualquier** archivo llamado `default.json` en **cualquier** carpeta". Eso incluye `src-tauri/capabilities/default.json`, que es el archivo de **permisos** de la app (le dice a Tauri que la ventana puede usar el abridor de enlaces y cerrarse).

Si no lo arreglas, ese archivo no se subirá a GitHub, el robot compilará la app **sin permisos**, y la versión publicada fallará de formas raras (por ejemplo, al cerrar la ventana).

### La solución

Abre `.gitignore` y **borra la línea `default.json`**. Si esa línea estaba ahí para ignorar algún otro `default.json` concreto (por ejemplo uno en la raíz), cámbiala por `/default.json` (con barra: "solo el de la raíz").

Tu `.gitignore` debería quedar así:

```gitignore
.DS_Store
node_modules
/build
/.svelte-kit
/package
.env
.env.*
!.env.example
vite.config.js.timestamp-*
vite.config.ts.timestamp-*
```

> [!NOTE]
> `src-tauri/` tiene su propio `.gitignore` que ya ignora `/target/` y `/gen/schemas`. Ese está bien, no lo toques.

---

## 2.2. 🔴 Imprescindible: una sola fuente para el número de versión

Ahora mismo la versión `0.1.0` está escrita en **tres** sitios:

| Archivo | Línea |
|---------|-------|
| `package.json` | `"version": "0.1.0"` |
| `src-tauri/tauri.conf.json` | `"version": "0.1.0"` |
| `src-tauri/Cargo.toml` | `version = "0.1.0"` |

El que **manda** para la app instalada es el de `tauri.conf.json`. Si un día subes uno y olvidas otro, tendrás versiones descuadradas. Para reducir el riesgo, Tauri permite que `tauri.conf.json` lea la versión de `package.json`.

En `src-tauri/tauri.conf.json` cambia:

```json
"version": "0.1.0",
```

por:

```json
"version": "../package.json",
```

A partir de ahora solo tendrás que cambiar la versión en **dos** sitios: `package.json` y `src-tauri/Cargo.toml` (el de Cargo no es crítico pero conviene mantenerlo igual). Lo detallamos en el [documento 10](10-versiones-y-changelog.md).

---

## 2.3. 🟡 Recomendado: datos de la app

Son los "datos de ficha" de la aplicación: quién la hace, de qué va, de quién son los derechos. Ahora tienen valores de plantilla (`"A Tauri App"`, `authors = ["you"]`) o están vacíos.

La duda razonable es: **¿dónde se ve cada uno?** La respuesta corta es que **no todos se ven**. Algunos aparecen delante de quien usa la app; otros solo los lee quien mira el código. Abajo tienes cada campo con su sitio exacto, y al final una tabla resumen con lo que merece la pena.

> [!TIP]
> Si solo vas a hacer una cosa de esta sección, que sea **`publisher` y `copyright` en `tauri.conf.json`**. Son los dos que más se notan. El resto es orden y limpieza.

### Primero, lo que ya está bien: `productName`

En `src-tauri/tauri.conf.json` ya tienes `"productName": "simonides-md"`. Es **el dato que más se ve**, para que tengas la referencia de lo que significa "verse":

- El nombre en la barra de menús del Mac (arriba a la izquierda, junto a la manzana).
- El nombre bajo el icono en el Dock, en Launchpad y en la carpeta Aplicaciones.
- El nombre del menú Inicio de Windows y de la lista de aplicaciones instaladas.
- El nombre de los archivos de instalación (`simonides-md_0.1.0_aarch64.dmg`).

No hay que cambiarlo.

### `src-tauri/tauri.conf.json`, dentro de `"bundle"`: lo que sí se ve

Añade estas claves junto a `"active"`, `"targets"` e `"icon"`:

```json
"bundle": {
  "active": true,
  "targets": "all",
  "publisher": "Tu Nombre",
  "copyright": "© 2026 Tu Nombre",
  "category": "Productivity",
  "shortDescription": "Visor de notas Markdown enlazadas",
  "longDescription": "simonides-md es un visor y editor local de notas Markdown que se enlazan como artículos de Wikipedia y se sincronizan con un repositorio de GitHub.",
  "icon": [ ...lo que ya hay... ]
}
```

#### `publisher` (editor o fabricante): se ve en **Windows**

Es "quién publica la app". Aparece:

- En **Configuración → Aplicaciones → Aplicaciones instaladas**: debajo del nombre "simonides-md" sale el editor. Es donde la gente va a desinstalar.
- En el **instalador** de Windows (en el `.msi` es el campo "Manufacturer"; en el `.exe` de instalación, el "Publisher").

**Por qué importa**: si no lo pones, Tauri usa la segunda parte del `identifier` (`io.`**`github`**`.laura-alonso.simonides-md`), así que Windows mostraría como editor **"github"**: parecería que la app es de GitHub. En Mac este campo no se ve.

#### `copyright` (derechos de autor): se ve en **Mac y Windows**

- **Mac**: con la app abierta, menú **simonides-md → Acerca de simonides-md**. Sale una ventanita con el icono, el nombre, la versión y, debajo, esta línea de copyright. También en Finder: clic derecho sobre la app → **Obtener información**.
- **Windows**: clic derecho sobre `simonides-md.exe` → **Propiedades → Detalles → Copyright**.

Sin él, la ventana "Acerca de" queda con un hueco vacío. Es un detalle, pero es de lo primero que mira alguien que quiere saber quién ha hecho la app.

#### `category` (categoría): se ve **poco**, solo en Mac

Le dice a macOS qué tipo de app es (`Productivity` = productividad). Se nota si en Finder, dentro de **Aplicaciones**, eliges **Visualización → Usar grupos → Categoría de la aplicación**: simonides-md aparecerá en el grupo "Productividad" en vez de en "Otras". Casi nadie usa esa vista, pero cuesta una línea.

#### `shortDescription` y `longDescription`: en Mac y Windows **casi no se ven**

Se usan sobre todo en los paquetes de **Linux** (la descripción que sale en el gestor de software). simonides-md no se publica para Linux, así que hoy su efecto es mínimo. Ponerlas no hace daño y deja el proyecto preparado si algún día lo publicas para Linux. **Puedes saltártelas.**

### `src-tauri/Cargo.toml`: **no lo ve quien usa la app**

```toml
[package]
name = "simonides-md"
version = "0.1.0"
description = "Visor y editor de notas Markdown enlazadas, sincronizadas con Git"
authors = ["Tu Nombre"]
edition = "2024"
license = "MIT"
repository = "https://github.com/<tu-usuario>/simonides-md"
```

Es la "ficha" del programa Rust para las herramientas de Rust. Estos campos **no aparecen en ninguna ventana de la app ni del instalador** en Mac o Windows. Para eso están los de `tauri.conf.json`.

Entonces, ¿para qué rellenarlos?

- **Para quien lea el código** en GitHub: al abrir `Cargo.toml` verá de qué va el proyecto, quién lo hizo, con qué licencia y dónde está el repositorio, en lugar de "A Tauri App" y "you", que dan imagen de proyecto a medio hacer.
- **`license`** deja escrito, en un formato que las herramientas entienden, que el código es MIT (complementa el archivo `LICENSE` del [paso 2.6](#26--recomendado-archivo-de-licencia)).
- Solo tendrían un efecto real si publicaras el código Rust como librería en crates.io, cosa que no vamos a hacer.

### `package.json`: **tampoco lo ve nadie**

```json
"description": "Visor y editor de notas Markdown enlazadas, sincronizadas con Git",
```

Lo mismo que `Cargo.toml`, pero para las herramientas de JavaScript. Solo se vería si publicaras el paquete en npm. Es **pura limpieza**: que no quede el campo vacío.

> [!NOTE]
> La descripción que **sí lee la gente en GitHub** no es ninguna de estas: es la del cuadro **About** del repositorio (a la derecha de la página principal). Se pone con `--description` al crear el repo ([paso 3.6](03-git-y-github.md#36-crear-el-repositorio-en-github-y-subirlo)) o con el engranaje ⚙️ junto a "About" ([paso 3.10](03-git-y-github.md#310-ajustes-útiles-del-repositorio-en-github)).

### Resumen: dónde se ve cada campo

| Archivo | Campo | Dónde se ve | ¿Merece la pena? |
|---------|-------|-------------|------------------|
| `tauri.conf.json` | `productName` | Menú, Dock, Aplicaciones, menú Inicio, instaladores | Ya está bien ✅ |
| `tauri.conf.json` | `publisher` | Windows: lista de apps instaladas e instalador | **Sí** (si no, sale "github") |
| `tauri.conf.json` | `copyright` | Mac: "Acerca de" y "Obtener información" · Windows: Propiedades del `.exe` | **Sí** |
| `tauri.conf.json` | `category` | Mac: Finder agrupado por categoría | Opcional, una línea |
| `tauri.conf.json` | `shortDescription` / `longDescription` | Casi solo en Linux | Opcional |
| `Cargo.toml` | `description`, `authors`, `license`, `repository` | Solo quien lee el código | Recomendable por orden |
| `package.json` | `description` | Solo quien lee el código | Recomendable por orden |
| GitHub | About del repositorio | Página del repo en GitHub | **Sí** (es lo que lee la gente que llega) |

### Cómo comprobarlo tú misma

Cuando compiles la app ([documento 4](04-compilar-en-tu-mac.md)), ábrela desde Aplicaciones y ve a **simonides-md → Acerca de simonides-md**: verás tu línea de copyright. Así tendrás la prueba de que el cambio ha llegado a la app.

> [!NOTE]
> Con `pnpm tauri dev` no siempre se ve igual que en la app instalada: algunos de estos datos solo se graban al **empaquetar** con `pnpm tauri build`.

### ¿Y el `identifier`?

En `tauri.conf.json` también está el `"identifier"`. No es un dato que vea la gente, pero es tan importante que tiene su propio paso: el [2.9](#29--imprescindible-elegir-el-identifier-definitivo).

---

## 2.4. 🟡 Recomendado: icono propio

Los iconos están en `src-tauri/icons/`. Si siguen siendo los de la plantilla de Tauri (un logo amarillo/azul), conviene poner uno propio.

1. Crea una imagen **cuadrada de 1024×1024 píxeles en PNG** con fondo transparente (puedes usar Figma, Canva, Keynote…).
2. Guárdala, por ejemplo, como `app-icon.png` en la raíz del proyecto.
3. Ejecuta en la terminal, desde la carpeta del proyecto:

   ```bash
   pnpm tauri icon app-icon.png
   ```

   Esto regenera **todos** los tamaños y formatos (`.icns` para Mac, `.ico` para Windows…) en `src-tauri/icons/`.

---

## 2.5. 🔴 Imprescindible: la OAuth App de GitHub (el "Client ID")

### Qué es y por qué importa

Para el botón "Iniciar sesión con GitHub", la app necesita identificarse ante GitHub con un **Client ID** de una **OAuth App** que tú registras. El código lo lee de la variable `SIMONIDESMD_GITHUB_CLIENT_ID` **en el momento de compilar** (`src-tauri/src/github.rs`, `option_env!`). Es decir: el Client ID queda **grabado dentro** del instalador.

Si el robot compila sin esa variable, la app publicada mostrará el error "The GitHub client ID is not configured" y nadie podrá iniciar sesión.

### ¿Es secreto?

**No.** El *Client ID* es público por diseño (es como el nombre de la app ante GitHub). Lo que sería secreto es un *Client Secret*, pero simonides-md usa el **flujo de dispositivo** (*device flow*), que **no lo necesita**. Por eso es seguro meterlo en el instalador. Lo guardaremos en GitHub como **variable** (no como secreto), aunque guardarlo como secreto también funcionaría.

### Si ya tienes una OAuth App (la que usas para `pnpm tauri dev`)

Puedes reutilizarla. Solo comprueba en GitHub:

1. Ve a **github.com → tu foto (arriba a la derecha) → Settings → Developer settings (abajo del todo a la izquierda) → OAuth Apps**.
2. Entra en tu app.
3. Comprueba que la casilla **"Enable Device Flow"** está marcada.
4. Opcional pero recomendable: cambia **Application name** a "simonides-md" y **Homepage URL** a la URL de tu repositorio (`https://github.com/<tu-usuario>/simonides-md`). Ese nombre es lo que verá la gente en la pantalla de autorización de GitHub.
5. Copia el **Client ID** (empieza por `Ov23…` o `Iv1.…`). Lo necesitarás en el [documento 5](05-github-actions.md).

### Si no la tienes, créala

1. **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Rellena:
   - **Application name**: `simonides-md`
   - **Homepage URL**: `https://github.com/<tu-usuario>/simonides-md`
   - **Authorization callback URL**: la misma URL (el flujo de dispositivo no la usa, pero el formulario la exige).
3. Pulsa **Register application**.
4. En la página de la app, marca **Enable Device Flow** y guarda.
5. Copia el **Client ID**. **No** generes *client secret*: no hace falta.

> [!TIP]
> Podrías tener dos OAuth Apps: "simonides-md (dev)" para desarrollo y "simonides-md" para las versiones publicadas. No es necesario al principio.

---

## 2.6. 🟡 Recomendado: archivo de licencia

`package.json` dice `"license": "MIT"`, pero no hay archivo `LICENSE`. Sin licencia explícita, legalmente nadie puede reutilizar tu código aunque el repositorio sea público (sí pueden descargar y usar la app).

- **MIT** = "haz lo que quieras con esto, pero mantén mi nombre y no me hago responsable". Es la más común en proyectos pequeños.
- Para crearlo fácil: cuando crees el repositorio en GitHub ([documento 3](03-git-y-github.md)) puedes añadir el archivo después desde la web: **Add file → Create new file**, escribe `LICENSE` como nombre, y GitHub mostrará un botón **"Choose a license template"** que lo rellena solo.

---

## 2.7. 🟡 Recomendado: un README para el público

El `README.md` actual es el de la plantilla de Tauri ("This template should help get you started…"). Es lo primero que ve cualquiera que llegue a tu repositorio. En [`plantillas/README-publico.md`](plantillas/README-publico.md) tienes uno preparado con:

- Qué es simonides-md.
- Botón de descarga.
- Instrucciones para abrir la app sin firma en Mac y Windows.
- Cómo compilar desde el código.

Cópialo encima del `README.md` de la raíz y cambia `<tu-usuario>` por tu usuario de GitHub.

---

## 2.8. 🔴 Imprescindible: comprobar que no hay secretos en el código

Como el repositorio será **público**, cualquiera podrá leer todo lo que subas, **incluido el historial**: si subes un secreto y luego lo borras, sigue en el historial.

Comprueba:

- Que no hay archivos `.env` con contraseñas o tokens fuera de lo ignorado (`.env` y `.env.*` ya están en `.gitignore` ✅).
- Que no has pegado ningún token de GitHub (`ghp_…`, `gho_…`, `github_pat_…`) en el código. Puedes buscarlo así:

  ```bash
  grep -rn "ghp_\|gho_\|github_pat_" src src-tauri/src
  ```

  Si no sale nada, perfecto.

- El token de cada usuaria va al llavero del sistema, nunca a archivos. ✅ (así está diseñado).

---

## 2.9. 🔴 Imprescindible: elegir el `identifier` definitivo

> [!NOTE]
> ✅ **Hecho el 2 de diciembre de 2026.** Al cambiar el nombre de la app de md-visor a simonides-md, el identifier pasó de `com.mdvisor.app` a **`io.github.laura-alonso.simonides-md`**, y `KEYRING_SERVICE` en `github.rs` también. Este apartado queda como explicación de qué es el identifier y de por qué **no debe volver a cambiarse**.

**Qué vas a hacer**: decidir, de una vez para siempre, el identificador interno de la app. Mi recomendación es cambiar el actual (`com.mdvisor.app`) por **`io.github.laura-alonso.simonides-md`**. Son dos líneas de código y unos minutos.

**Por qué es imprescindible**: es lo único de este documento que **no se puede cambiar después de publicar** sin causar problemas a quien use la app. Todo lo demás (descripciones, icono, README…) puedes retocarlo en cualquier versión futura. Esto no.

### Qué es el `identifier`

En `src-tauri/tauri.conf.json` está esta línea:

```json
"identifier": "com.mdvisor.app",
```

Es el **DNI de la aplicación** para el sistema operativo. El nombre (`productName`, "simonides-md") es para las personas y puede repetirse: puede existir otra app llamada igual. El `identifier` es para el ordenador y tiene que ser **único en el mundo**.

Por eso se escribe como un dominio de internet **al revés**: quien tiene el dominio `ejemplo.com` usa identificadores que empiezan por `com.ejemplo.…`. Como el dominio es suyo, nadie más debería usar el mismo. Nadie lo comprueba: es una convención que todo el mundo respeta.

### Dónde lo usa simonides-md

Cada vez que la app guarda algo **en tu ordenador** (no en el vault), lo guarda en un "cajón" con este nombre:

| Qué se guarda | Dónde (en Mac) | Qué pasa si el identifier cambia |
|---|---|---|
| Qué repositorio de notas elegiste (`config.json`) | `~/Library/Application Support/com.mdvisor.app/` | La app no lo encuentra y vuelve a pedirte que elijas repositorio |
| Tus preferencias: zoom, sincronización automática, pestañas abiertas, índice plegado | Datos del navegador interno, también bajo ese nombre | Vuelven a los valores por defecto |
| El token de GitHub, en el **llavero** | Llavero de macOS, entrada "com.mdvisor.app" | Ver la nota de abajo |
| La identidad de la app ante macOS y Windows | Dentro de la propia app | El sistema la trata como **otra app distinta**: hay que volver a darle permisos (el "Abrir igualmente" del [documento 7](07-avisos-de-seguridad-y-firma.md)) y en Windows podría quedar instalada dos veces |

> [!NOTE]
> **El llavero es un caso especial.** El nombre de la entrada del llavero no se lee del `identifier`: está escrito aparte en el código (`KEYRING_SERVICE` en `src-tauri/src/github.rs`) y hoy coincide con él. Por eso, al cambiar el `identifier`, cambiamos también esa constante: para que los dos sigan siendo iguales y no haya confusión.

**Lo que NO se pierde nunca son las notas.** Están en `~/Documents/simonides-md/…`, una carpeta que no depende del identifier, y sobre todo en GitHub.

### Por qué cambiarlo después de publicar es mala idea

Imagina que publicas la v0.1.0 con `com.mdvisor.app` y en la v0.2.0 lo cambias. Quien actualice abrirá la app y se la encontrará como el primer día: sin sesión iniciada, sin repositorio elegido, sin sus preferencias y con los avisos de seguridad otra vez. No pierde notas, pero la sensación es de "se ha roto". Con el [actualizador automático](08-actualizaciones-automaticas.md) puede ser aún peor, porque para el sistema sería otra app.

**Antes de la primera publicación, en cambio, cambiarlo no cuesta nada**: la única persona afectada eres tú, y solo tendrás que iniciar sesión otra vez y volver a elegir el repositorio.

### Por qué cambiar `com.mdvisor.app`

El identificador actual lo puso la plantilla inicial y tiene dos pegas:

1. **Termina en `.app`**, que en Mac es la extensión de las aplicaciones (`simonides-md.app`). Tauri avisa al compilar de que no es recomendable, porque se puede confundir con el nombre del paquete de la app.
2. **`mdvisor.com` no es un dominio tuyo.** No da problemas técnicos hoy, pero si algún día alguien con ese dominio usa `com.mdvisor.…`, coincidiríais.

### La recomendación: `io.github.laura-alonso.simonides-md`

Cada cuenta de GitHub tiene un dominio propio para páginas web: el tuyo es `laura-alonso.github.io`. Al revés, en minúsculas y con el nombre de la app al final:

```json
"identifier": "io.github.laura-alonso.simonides-md",
```

- **Es tuyo de verdad**: nadie más puede tener tu cuenta de GitHub, así que nadie más tendrá ese dominio.
- **No termina en `.app`.**
- Es el formato que usan muchos proyectos de código abierto publicados en GitHub.

> [!IMPORTANT]
> Usa **solo minúsculas, números, guiones y puntos**: sin espacios, tildes ni mayúsculas. Tu usuario `Laura-Alonso` queda como `laura-alonso`.

### Paso a paso

1. **Abre `src-tauri/tauri.conf.json`** y cambia la línea del identifier:

   ```json
   "identifier": "io.github.laura-alonso.simonides-md",
   ```

2. **Abre `src-tauri/src/github.rs`** y, cerca del principio (línea 14), cambia:

   ```rust
   const KEYRING_SERVICE: &str = "com.mdvisor.app";
   ```

   por:

   ```rust
   const KEYRING_SERVICE: &str = "io.github.laura-alonso.simonides-md";
   ```

3. **Reinicia la app**: en la Terminal donde corre `pnpm tauri dev`, pulsa Ctrl+C y vuelve a lanzar `pnpm tauri dev`. Como ha cambiado código de Rust, tardará un poco más en arrancar.

4. **Inicia sesión con GitHub otra vez.** Para la app es como la primera vez.

5. **Elige `knowledge-wiki`** en la lista de repositorios. Como la carpeta ya está descargada en `Documentos/simonides-md/…`, la app la reutiliza directamente: no la vuelve a descargar.

6. **Vuelve a ajustar tus preferencias** (zoom, sincronización automática…). Las pestañas que tenías abiertas también se habrán cerrado.

### Cómo comprobar que ha funcionado

- En Finder, pulsa ⇧⌘G y ve a `~/Library/Application Support/`. Debe haber una carpeta nueva **`io.github.laura-alonso.simonides-md`** con un `config.json` dentro.
- Abre la app **Acceso a Llaveros** y busca `laura-alonso`: debe aparecer una entrada **`io.github.laura-alonso.simonides-md`**.
- Cierra y vuelve a abrir simonides-md: debe entrar directamente a tus notas, sin pedirte nada. Eso confirma que guarda y lee bien la configuración con el nuevo nombre.

### Limpieza (opcional)

Lo antiguo se queda en tu Mac sin usarse. Si quieres borrarlo:

- La carpeta `~/Library/Application Support/com.mdvisor.app`.
- En **Acceso a Llaveros**, la entrada **"com.mdvisor.app"** (clic derecho → Eliminar).

No pasa nada si lo dejas: ocupa muy poco.

### ¿Y si prefiero no cambiarlo?

También es válido: la app funciona igual con `com.mdvisor.app`. Lo único imprescindible es **decidirlo ahora** y no tocarlo después de publicar. Verás el aviso de Tauri sobre el `.app` al compilar, y puedes ignorarlo.

> [!CAUTION]
> Elijas lo que elijas, **a partir de la primera publicación no lo vuelvas a cambiar nunca**.

---

## 2.10. Comprobar que todo sigue funcionando

Después de los cambios, ejecuta las comprobaciones que hará el robot:

```bash
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
pnpm check
pnpm test
pnpm build
cd src-tauri && cargo test && cd ..
```

Las cuatro deben terminar sin errores. Si alguna falla, arréglala antes de seguir (o consulta [Problemas frecuentes](11-problemas-frecuentes.md)).

---

## ✅ Lista de comprobación

- [ ] Borrada la línea `default.json` de `.gitignore`
- [ ] `tauri.conf.json` → `"version": "../package.json"`
- [ ] Descripción y autoría en `Cargo.toml`, `package.json` y `tauri.conf.json`
- [x] `identifier` definitivo elegido (recomendado: `io.github.laura-alonso.simonides-md`), también en `KEYRING_SERVICE` de `github.rs`, y sesión y repositorio vueltos a elegir
- [ ] (Opcional) Icono propio generado con `pnpm tauri icon`
- [ ] OAuth App con **Device Flow** activado y **Client ID** copiado
- [ ] Sin secretos en el código
- [ ] `pnpm check`, `pnpm test`, `pnpm build` y `cargo test` pasan

---

<small>← [1. Conceptos básicos](01-conceptos-basicos.md) · [Índice](README.md) · [3. Git y GitHub desde cero](03-git-y-github.md) →</small>

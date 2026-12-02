# simonides-md

**Un palacio de la memoria hecho de Markdown.** Lee, escribe y enlaza tus notas como artículos de Wikipedia, sincronizadas con tu propio repositorio de GitHub.

> Simónides de Ceos (siglo V a. C.) inventó el palacio de la memoria: guardar cada recuerdo en un lugar. Aquí cada nota es una habitación y cada enlace, una puerta.

Ligero, local y para macOS y Windows. Tus notas son archivos `.md` normales en tu ordenador; no hay ningún servidor ni cuenta aparte.

<!-- Sustituye <tu-usuario> por tu nombre de usuario de GitHub en todo este archivo. -->

### [⬇️ Descargar la última versión](https://github.com/<tu-usuario>/simonides-md/releases/latest)

---

## Qué hace

- 📖 **Lectura cuidada**: tablas, listas de tareas, notas al pie, código resaltado, diagramas Mermaid, callouts (`> [!NOTE]`), imágenes e índice automático.
- 🔗 **Enlaces entre notas** con `[[Nombre de la nota]]`, con vista previa al pasar el ratón. Los enlaces a notas que no existen se distinguen y permiten crearlas.
- 🕸️ **Grafo** de cómo se conectan tus notas.
- ✏️ **Editor lado a lado** con vista previa en vivo y guardado automático.
- 🗂️ **Pestañas** con historial de atrás/adelante.
- 🔄 **Sincronización con Git**: tus notas viven en un repositorio de GitHub tuyo y se sincronizan entre ordenadores con un botón.
- 🌍 Español e inglés · modo claro y oscuro.

## Instalación

Ve a **[Releases](https://github.com/<tu-usuario>/simonides-md/releases/latest)** y descarga el archivo de tu sistema:

| Sistema | Archivo |
|---------|---------|
| Mac con chip Apple (M1, M2, M3, M4…) | `simonides-md_…_aarch64.dmg` |
| Mac con procesador Intel | `simonides-md_…_x64.dmg` |
| Windows 10/11 | `simonides-md_…_x64-setup.exe` |

¿No sabes qué Mac tienes? Menú  → **Acerca de este Mac**. Si pone "Chip Apple M…", es el primero; si pone "Procesador Intel…", el segundo.

### macOS

1. Abre el `.dmg` y arrastra **simonides-md** a **Aplicaciones**.
2. Abre simonides-md. Como la app no está firmada por Apple, aparecerá un aviso: pulsa **Hecho**.
3. Ve a **Ajustes del Sistema → Privacidad y seguridad**, baja hasta **Seguridad** y pulsa **Abrir igualmente** junto a "simonides-md".
4. Confirma con tu contraseña. Solo hace falta la primera vez.

Si aparece *"simonides-md está dañado y no se puede abrir"*, abre la app **Terminal** y ejecuta:

```bash
xattr -cr /Applications/simonides-md.app
```

### Windows

1. Ejecuta `simonides-md_…_x64-setup.exe`.
2. Si aparece **"Windows protegió su PC"**, pulsa **Más información** → **Ejecutar de todas formas**.
3. Sigue el instalador.

> Estos avisos aparecen porque simonides-md es un proyecto pequeño sin certificado de firma de pago. El código es público y puedes revisarlo en este repositorio.

## Primeros pasos

1. Pulsa **Iniciar sesión con GitHub**. Se abrirá el navegador; pega el código (ya está copiado) y autoriza.
2. Elige el repositorio donde quieres guardar tus notas, o crea uno nuevo (privado por defecto).
3. ¡Listo! Las notas se guardan en `Documentos/simonides-md/<usuario>/<repo>`.

En otro ordenador: instala simonides-md, inicia sesión y elige el mismo repositorio.

## Atajos

| Acción | Mac | Windows |
|--------|-----|---------|
| Nueva pestaña | ⌘T | Ctrl+T |
| Cambiar de pestaña | Ctrl+Tab | Ctrl+Tab |
| Grafo | ⌘G | Ctrl+G |
| Abrir enlace en pestaña nueva | ⌘+clic | Ctrl+clic |

## ¿Problemas o ideas?

Abre un [issue](https://github.com/<tu-usuario>/simonides-md/issues) indicando tu versión de simonides-md, tu sistema y los pasos para reproducir el problema.

## Compilar desde el código

Necesitas [Node.js](https://nodejs.org/), [pnpm](https://pnpm.io/) y [Rust](https://rustup.rs/).

```bash
pnpm install
SIMONIDESMD_GITHUB_CLIENT_ID=<client-id-de-tu-oauth-app> pnpm tauri dev     # desarrollo
SIMONIDESMD_GITHUB_CLIENT_ID=<client-id-de-tu-oauth-app> pnpm tauri build   # instalador
```

Necesitas una [OAuth App de GitHub](https://github.com/settings/developers) con **Device Flow** activado.

## Licencia

[MIT](LICENSE)

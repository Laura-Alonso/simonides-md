# 1. Conceptos básicos

Antes de tocar nada conviene entender **qué** vamos a hacer y **por qué**. Este documento no tiene comandos: solo ideas. Si alguna palabra te suena rara, está en el [glosario](12-glosario.md).

---

## 1.1. ¿Qué significa "poner en producción" una app de escritorio?

Cuando se habla de "producción" en una **web**, se refiere a subirla a un servidor para que la gente entre con el navegador. simonides-md **no es una web**: es una **aplicación de escritorio**, como Spotify o VS Code. No hay ningún servidor que mantener.

Para una app de escritorio, "poner en producción" significa:

1. **Compilar**: convertir tu código fuente (Svelte, TypeScript, Rust) en un programa que el ordenador ejecuta directamente.
2. **Empaquetar**: meter ese programa en un **instalador** que la gente sabe usar (un `.dmg` en Mac, un `.exe` o `.msi` en Windows).
3. **Distribuir**: poner esos instaladores en un sitio público donde se puedan descargar. En nuestro caso: la sección **Releases** de GitHub.
4. **Actualizar**: cuando mejoras la app, repetir lo anterior y, idealmente, que la app avise a quien la tiene instalada.

> [!NOTE]
> Como simonides-md es "local-first" (todo pasa en el ordenador de cada persona y la sincronización va por su propio repositorio de GitHub), **tú no pagas ni mantienes servidores**. Cada persona que instala la app usa su propia cuenta de GitHub para sus notas.

---

## 1.2. Código fuente vs. programa compilado

Ahora mismo tienes **código fuente**: archivos de texto (`.svelte`, `.ts`, `.rs`) que las personas pueden leer y editar. El ordenador no puede ejecutarlos tal cual.

Cuando ejecutas `pnpm tauri dev`, pasan dos cosas por debajo:

- **Vite** convierte el código Svelte/TypeScript en HTML + JavaScript + CSS (la "cara" de la app).
- **Cargo** (la herramienta de Rust) compila el código Rust de `src-tauri/` en un programa nativo (la "maquinaria": git, GitHub, archivos, llavero).

Tauri junta las dos cosas: un programa nativo pequeño que abre una ventana con el **navegador interno del sistema** (WebKit en Mac, WebView2 en Windows) mostrando tu interfaz. Por eso las apps Tauri pesan ~10 MB en lugar de los ~150 MB de las apps Electron.

```mermaid
flowchart TB
    subgraph Fuente["Código fuente (lo que editas)"]
      S[src/ — Svelte + TS]
      R[src-tauri/src/ — Rust]
    end
    S -->|vite build| W[build/ — HTML, JS, CSS]
    R -->|cargo build --release| N[Programa nativo]
    W --> T[Tauri lo empaqueta todo]
    N --> T
    T --> MAC[simonides-md.app / .dmg]
    T --> WIN[simonides-md-setup.exe / .msi]
```

---

## 1.3. "Compilar para cada sistema"

Un programa compilado **solo funciona en el sistema para el que se compiló**:

| Sistema | Procesador | Nombre técnico ("target") | Formato del instalador |
|---------|------------|---------------------------|------------------------|
| Mac moderno (M1, M2, M3, M4…) | ARM | `aarch64-apple-darwin` | `.dmg` |
| Mac antiguo (Intel, antes de 2020) | x86-64 | `x86_64-apple-darwin` | `.dmg` |
| Windows 10/11 | x86-64 | `x86_64-pc-windows-msvc` | `.exe` (NSIS) y `.msi` |

**Problema**: tú tienes un Mac. Desde un Mac no se puede compilar cómodamente para Windows.

**Solución**: **GitHub Actions** nos presta ordenadores en la nube (uno con macOS y otro con Windows) que compilan la app por nosotras. Gratis para repositorios públicos.

---

## 1.4. ¿Qué es Git y qué es GitHub? (no son lo mismo)

- **Git** es un programa que guarda el **historial** de tu proyecto. Cada vez que haces un *commit*, guarda una "foto" de todos los archivos con un mensaje ("Añade vista de grafo"). Puedes volver atrás, ver qué cambió, trabajar en paralelo en *ramas*… Funciona sin internet, en tu ordenador.
- **GitHub** es una web donde **subes** ese historial para tenerlo en la nube, compartirlo y colaborar. Además ofrece extras: *Releases* (descargas), *Actions* (robots), *Issues* (avisos de errores), *Pull Requests* (propuestas de cambio).

Curiosamente, simonides-md ya usa Git y GitHub **para las notas** de quien la usa. Ahora vamos a usarlos también **para el código de la propia app**. Son dos repositorios distintos:

| Repositorio | Contiene | Quién lo tiene |
|-------------|----------|----------------|
| `simonides-md` (el que crearemos) | El **código** de la aplicación | Tú. Público, para que la gente descargue |
| El "vault" de cada persona | Sus **notas** `.md` | Cada usuaria, en su propia cuenta |

> [!WARNING]
> Ahora mismo la carpeta `simonides-md` **no es un repositorio git** (lo hemos comprobado). Es lo primero que haremos en el [documento 3](03-git-y-github.md). Hasta entonces, si borras algo por error no hay forma de recuperarlo.

---

## 1.5. ¿Qué es una "Release" de GitHub?

Una **Release** (lanzamiento) es una página de tu repositorio asociada a una versión concreta (por ejemplo `v0.1.0`) que contiene:

- Un título y unas notas ("Novedades: …").
- Los **archivos descargables** (*assets*): el `.dmg`, el `.exe`, el `.msi`…
- Automáticamente, el código fuente de esa versión en `.zip`.

La gente llegará a `https://github.com/<tu-usuario>/simonides-md/releases/latest` y descargará el archivo de su sistema. Esa es "la tienda" de tu app.

---

## 1.6. ¿Qué es CI/CD y GitHub Actions?

- **CI** (*Continuous Integration*, integración continua): cada vez que subes un cambio, un robot ejecuta las comprobaciones (`pnpm check`, `pnpm test`, `cargo test`) para avisarte si has roto algo. Así no te enteras por una usuaria enfadada.
- **CD** (*Continuous Delivery*, entrega continua): cuando decides publicar, un robot compila e incluye los instaladores en una Release sin que tengas que hacerlo a mano.

**GitHub Actions** es el servicio de GitHub que ejecuta esos robots. Los robots se describen en archivos `.yml` dentro de la carpeta `.github/workflows/` del proyecto. Cada archivo es un **workflow** (flujo de trabajo). Los veremos con detalle en el [documento 5](05-github-actions.md).

Esto es lo que pedías con "que cuando haga un cambio pueda implementarse directamente": **subir un cambio → se comprueba solo**, y **crear una etiqueta de versión → se compila y publica solo**.

> [!IMPORTANT]
> ¿Por qué no publicar automáticamente **cada** cambio? Porque cada versión publicada llega a la gente. Es mejor agrupar varios cambios, probarlos y decidir tú cuándo sale una versión. Lo automático es *todo el trabajo pesado*; la decisión de "ahora sí, publicamos" es tuya (un solo comando).

---

## 1.7. Versiones

Cada publicación lleva un número como `0.1.0`, `0.2.0`, `1.0.0`. Se usa el sistema **SemVer** (versionado semántico): `MAYOR.MENOR.PARCHE`. Lo explicamos en el [documento 10](10-versiones-y-changelog.md). Por ahora basta saber que:

- Empezamos en `0.1.0` (ya está así en el proyecto).
- Las versiones `0.x` indican "todavía en desarrollo, puede cambiar".
- Una **etiqueta** (*tag*) de git llamada `v0.1.0` marca el punto exacto del historial que corresponde a esa versión. Crear esa etiqueta es lo que dispara la publicación.

---

## 1.8. Firma de código (la parte molesta)

macOS y Windows desconfían de los programas descargados de internet que no están **firmados** por un desarrollador verificado. Sin firma:

- **macOS** dirá "No se puede abrir simonides-md porque Apple no puede comprobar si contiene software malicioso" (o incluso "está dañado").
- **Windows** mostrará una pantalla azul de SmartScreen: "Windows protegió su PC".

Se puede abrir igualmente siguiendo unos pasos, y para empezar es lo normal en proyectos pequeños. Firmar oficialmente cuesta dinero (Apple: 99 $/año). Lo explicamos todo en el [documento 7](07-avisos-de-seguridad-y-firma.md).

---

## 1.9. Actualizaciones automáticas

Sin hacer nada extra, cuando publiques la v0.2.0 la gente tendrá que ir a GitHub, descargarla e instalarla encima. Tauri tiene un **plugin de actualizaciones** que hace que la app compruebe sola si hay versión nueva, la descargue y se reinicie actualizada. Requiere unos cambios en el código y una pareja de claves. Lo vemos en el [documento 8](08-actualizaciones-automaticas.md).

---

## 1.10. El mapa completo

```mermaid
sequenceDiagram
    actor Tú
    participant Mac as Tu Mac
    participant GH as GitHub (repo)
    participant GA as GitHub Actions
    participant R as Release
    actor U as Usuaria

    Tú->>Mac: Editas código, pruebas con pnpm tauri dev
    Mac->>GH: git push
    GH->>GA: "¡Hay cambios!"
    GA-->>GH: ✅ tests OK (o ❌ algo se rompió)
    Tú->>GH: git tag v0.2.0 + git push --tags
    GH->>GA: "¡Nueva versión!"
    GA->>GA: Compila en macOS y Windows (≈15 min)
    GA->>R: Sube .dmg, .exe, .msi (borrador)
    Tú->>R: Revisas y pulsas "Publish"
    U->>R: Descarga e instala
    Note over U,R: Con el plugin de actualización,<br/>la app avisa sola
```

---

<small>[Índice](README.md) · [2. Preparar el proyecto](02-preparar-el-proyecto.md) →</small>

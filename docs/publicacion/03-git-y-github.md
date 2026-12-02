# 3. Git y GitHub desde cero

En este documento convertimos la carpeta `simonides-md` en un **repositorio git** y lo subimos a **GitHub**. Es el paso del que depende todo lo demás.

> [!IMPORTANT]
> Haz antes los cambios del [documento 2](02-preparar-el-proyecto.md), **sobre todo el arreglo del `.gitignore`**. Lo que subas en el primer commit queda para siempre en el historial.

---

## 3.1. Cómo se usa la terminal en esta guía

Todos los comandos se escriben en la app **Terminal** (o en la terminal de VS Code), y **siempre desde la carpeta del proyecto**. Para ir a ella:

```bash
cd ~/projects/simonides-md
```

- Los bloques de código que empiezan por `#` son comentarios: no hace falta escribirlos.
- Cuando veas `<tu-usuario>`, cámbialo **entero** (incluidos `<` y `>`) por tu nombre de usuario de GitHub.
- Si un comando falla, **lee el mensaje**: suele decir qué pasa. Y mira [Problemas frecuentes](11-problemas-frecuentes.md).

---

## 3.2. Configurar tu identidad en git (una sola vez en la vida)

Cada commit lleva el nombre y el email de quien lo hizo. Compruébalo:

```bash
git config --global user.name
git config --global user.email
```

Si no aparece nada, configúralo:

```bash
git config --global user.name "Tu Nombre"
git config --global user.email "tu-email@ejemplo.com"
git config --global init.defaultBranch main
```

> [!TIP]
> **Privacidad**: el email de los commits es **público** en un repositorio público. Si prefieres no mostrar tu email real, GitHub te da uno anónimo: ve a **Settings → Emails**, marca **"Keep my email addresses private"** y usa el que aparece, con forma `12345678+<tu-usuario>@users.noreply.github.com`.

---

## 3.3. Crear el repositorio local

```bash
cd ~/projects/simonides-md
git init
```

Esto crea una carpeta oculta `.git` donde git guarda el historial. Ya es un repositorio, aunque vacío.

### Ver qué se va a guardar

```bash
git status
```

Verás una lista de archivos en rojo ("untracked", sin seguimiento). **Revisa esa lista con calma**. Debes ver cosas como `src/`, `src-tauri/`, `package.json`, `pnpm-lock.yaml`, `docs/`… y **no** debes ver:

- `node_modules/`
- `build/`
- `.svelte-kit/`
- `src-tauri/target/`
- ningún `.env`

Y **sí** debe aparecer (si haces `git status -uall | grep capabilities`) `src-tauri/capabilities/default.json`. Si no aparece, revisa el [paso 2.1](02-preparar-el-proyecto.md#21--imprescindible-arreglar-el-gitignore).

---

## 3.4. El primer commit

Un **commit** es una "foto" del proyecto con un mensaje. Se hace en dos pasos:

1. **`git add`**: elegir qué cambios entran en la foto (el "escenario", *staging*).
2. **`git commit`**: hacer la foto.

```bash
git add -A
git commit -m "Primera versión de simonides-md"
```

- `-A` = "todos los cambios" (respetando `.gitignore`).
- `-m "..."` = el mensaje.

Comprueba que se ha creado:

```bash
git log --oneline
```

Verás una línea con un código (el identificador del commit, p. ej. `a1b2c3d`) y tu mensaje.

---

## 3.5. ¿Repositorio público o privado?

| | Público | Privado |
|---|---------|---------|
| Cualquiera puede **descargar** los instaladores de las Releases | ✅ Sí | ❌ No: solo quien tenga acceso al repo |
| Las **actualizaciones automáticas** funcionan sin más | ✅ Sí | ❌ No (la app no puede leer releases privadas) |
| Minutos de GitHub Actions | ✅ Ilimitados y gratis | ⚠️ 2.000 min/mes gratis, y los minutos de **macOS cuentan ×10** (una publicación puede gastar ~300–400) |
| El código es visible | Sí, cualquiera puede leerlo | No |

**Recomendación: público.** Tu objetivo es que la gente descargue la app, y el código no contiene secretos (ver [2.8](02-preparar-el-proyecto.md#28--imprescindible-comprobar-que-no-hay-secretos-en-el-código)).

> [!NOTE]
> Si quieres mantener el código privado, existe una alternativa: dos repositorios, uno privado con el código y otro público vacío solo para las Releases. Es más complicado; no lo cubrimos aquí.

---

## 3.6. Crear el repositorio en GitHub y subirlo

Tienes la herramienta `gh` (la terminal oficial de GitHub) instalada y con la sesión iniciada. Es la forma más fácil:

```bash
gh repo create simonides-md --public --source=. --remote=origin --push \
  --description "Visor y editor de notas Markdown enlazadas, sincronizadas con Git"
```

Qué hace cada parte:

- `gh repo create simonides-md`: crea en tu cuenta un repositorio llamado `simonides-md`.
- `--public`: público (cambia a `--private` si así lo decides).
- `--source=.`: usa la carpeta actual (`.`) como contenido.
- `--remote=origin`: guarda la dirección del repositorio de GitHub con el nombre `origin` (el nombre convencional del "remoto principal").
- `--push`: sube los commits.

Al terminar te mostrará la URL, algo como `https://github.com/<tu-usuario>/simonides-md`. Ábrela en el navegador: verás todos tus archivos. 🎉

### Alternativa sin `gh` (por la web)

1. En github.com pulsa **+** (arriba a la derecha) → **New repository**.
2. Nombre `simonides-md`, público, **sin** marcar "Add a README", "Add .gitignore" ni "license" (el repositorio debe estar vacío).
3. Pulsa **Create repository** y copia los comandos de la sección "…or push an existing repository from the command line":

   ```bash
   git remote add origin https://github.com/<tu-usuario>/simonides-md.git
   git branch -M main
   git push -u origin main
   ```

---

## 3.7. Lo que acabas de crear

```mermaid
flowchart LR
    subgraph Mac["Tu Mac"]
      WD[Carpeta de trabajo<br/>los archivos que editas]
      L[(.git<br/>historial local)]
    end
    subgraph Nube["GitHub"]
      O[(origin<br/>historial en la nube)]
    end
    WD -- "git add + git commit" --> L
    L -- "git push" --> O
    O -- "git pull" --> L
```

- **Carpeta de trabajo**: lo que ves y editas.
- **Repositorio local** (`.git`): el historial en tu Mac.
- **Remoto `origin`**: el historial en GitHub.

Tus cambios **no** llegan a GitHub hasta que haces `commit` **y** `push`.

---

## 3.8. Los 8 comandos de git que vas a usar el 95 % del tiempo

| Comando | Para qué |
|---------|----------|
| `git status` | ¿Qué he cambiado? ¿En qué rama estoy? Úsalo **todo el rato**. |
| `git diff` | Ver exactamente qué líneas han cambiado. |
| `git add -A` | Preparar todos los cambios para el commit. |
| `git commit -m "mensaje"` | Guardar la foto. |
| `git push` | Subir los commits a GitHub. |
| `git pull` | Bajar los commits de GitHub (por ejemplo, si fusionaste algo en la web). |
| `git switch -c nombre` | Crear una rama nueva y cambiarte a ella. |
| `git switch main` | Volver a la rama principal. |

Y para ver el historial: `git log --oneline --graph`.

> [!TIP]
> **Mensajes de commit**: escríbelos en imperativo y concretos: "Añade búsqueda de texto", "Corrige el scroll del índice". Evita "cambios", "arreglos", "wip". Te lo agradecerás al escribir las notas de versión ([doc 10](10-versiones-y-changelog.md)).

---

## 3.9. Proteger la rama `main` (recomendado, después del doc 5)

Más adelante, cuando tengas la integración continua ([doc 5](05-github-actions.md)), conviene impedir que se suba a `main` código que no pasa los tests. Lo explicamos en el [documento 9](09-lanzar-mejoras-dia-a-dia.md#97-proteger-la-rama-main). De momento, no hace falta.

---

## 3.10. Ajustes útiles del repositorio en GitHub

En la página del repo → **Settings**:

- **General → Features**: deja **Issues** activado (para que la gente te avise de errores). Puedes desactivar **Wiki** y **Projects** si no los usarás.
- **General → Pull Requests**: marca **"Automatically delete head branches"** (borra las ramas al fusionarlas; mantiene todo limpio).
- En la página principal del repo, el engranaje ⚙️ junto a **About**: añade descripción, la URL de releases y *topics* como `markdown`, `notes`, `tauri`, `svelte`. Ayuda a que la encuentren.

---

## ✅ Lista de comprobación

- [ ] `git config` con nombre y email
- [ ] `git init` hecho
- [ ] `git status` revisado: sin `node_modules`, `target`, `build`, `.env`; con `capabilities/default.json`
- [ ] Primer commit hecho
- [ ] Repositorio creado en GitHub (público recomendado) y código subido
- [ ] Ves tus archivos en `https://github.com/<tu-usuario>/simonides-md`

---

<small>← [2. Preparar el proyecto](02-preparar-el-proyecto.md) · [Índice](README.md) · [4. Compilar en tu Mac](04-compilar-en-tu-mac.md) →</small>

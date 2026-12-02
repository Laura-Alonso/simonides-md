# 6. Tu primera versión publicada

Llegó el momento: vamos a publicar **simonides-md v0.1.0** para que cualquiera la descargue. Requisitos: haber completado los documentos [2](02-preparar-el-proyecto.md), [3](03-git-y-github.md) y [5](05-github-actions.md), y que "Comprobaciones" esté en verde.

---

## 6.1. Resumen del proceso

```mermaid
flowchart TD
    A[1. Todo subido y en verde] --> B[2. Versión correcta en package.json]
    B --> C[3. Crear etiqueta v0.1.0]
    C --> D[4. Subir la etiqueta]
    D --> E[5. GitHub Actions compila ≈15–20 min]
    E --> F[6. Release en borrador]
    F --> G[7. Probar los instaladores]
    G --> H[8. Escribir novedades y Publish]
    H --> I[🎉 Pública]
```

---

## 6.2. Paso 1 — Asegúrate de que todo está subido

```bash
git status
```

Debe decir `nothing to commit, working tree clean` y `Your branch is up to date with 'origin/main'`. Si hay cambios pendientes, haz commit y push.

Comprueba en GitHub → **Actions** que la última ejecución de **Comprobaciones** está en verde ✅.

> [!CAUTION]
> **Última oportunidad para el `identifier`.** Si todavía no has hecho el [paso 2.9](02-preparar-el-proyecto.md#29--imprescindible-elegir-el-identifier-definitivo), hazlo ahora. Después de publicar ya no se debe cambiar.

---

## 6.3. Paso 2 — La versión

Para la primera versión dejamos `0.1.0`, que ya está en `package.json` y `src-tauri/Cargo.toml`. Compruébalo:

```bash
node -p "require('./package.json').version"
```

Debe mostrar `0.1.0`. (Para las siguientes versiones, ver [doc 10](10-versiones-y-changelog.md).)

---

## 6.4. Paso 3 — Crear la etiqueta

Una **etiqueta** (*tag*) es un nombre fijo que apunta a un commit concreto. Es como poner un marcapáginas en el historial: "aquí está la versión 0.1.0".

```bash
git tag v0.1.0
```

> [!IMPORTANT]
> El nombre de la etiqueta debe ser **`v` + la versión de `package.json`**, exactamente. El workflow lo comprueba y se detiene si no coinciden.

---

## 6.5. Paso 4 — Subir la etiqueta

`git push` normal **no** sube las etiquetas. Hay que decirlo explícitamente:

```bash
git push origin v0.1.0
```

(o `git push --tags` para subir todas las etiquetas locales).

En cuanto llega a GitHub, se dispara el workflow **"Publicar versión"**.

---

## 6.6. Paso 5 — Esperar a que compile

Ve a GitHub → **Actions**. Verás "Publicar versión" con **tres** trabajos en paralelo:

- Compilar (macOS Apple (M1/M2/M3/M4))
- Compilar (macOS Intel)
- Compilar (Windows)

Tardan unos **15–25 minutos** la primera vez. Puedes cerrar la página; GitHub te enviará un email si algo falla.

Si alguno sale en rojo ❌, haz clic en él, busca el paso rojo y lee el error. Consulta [Problemas frecuentes](11-problemas-frecuentes.md). Para reintentar después de arreglarlo, ver [6.11](#611-si-hay-que-repetir-la-publicación).

---

## 6.7. Paso 6 — Encontrar el borrador

Cuando los tres estén en verde:

1. Ve a la página principal del repo → a la derecha, **Releases** (o directamente `https://github.com/<tu-usuario>/simonides-md/releases`).
2. Verás **"simonides-md v0.1.0"** con la etiqueta **Draft** (borrador). Solo tú la ves.
3. Despliega **Assets**: deben estar los `.dmg`, `.exe`, `.msi` y `.tar.gz`.

---

## 6.8. Paso 7 — Probar antes de publicar

**No publiques sin probar.** Descarga el instalador de tu sistema desde el borrador y haz lo mismo que en el [paso 4.4](04-compilar-en-tu-mac.md#44-probarla-como-lo-haría-una-usuaria).

Esta vez **sí** verás el aviso de seguridad de macOS, porque el archivo viene de internet. Sigue las instrucciones del [documento 7](07-avisos-de-seguridad-y-firma.md) para abrirla. Así sabrás exactamente qué experimentará la gente.

Si tienes acceso a un PC con Windows (de alguien de confianza, o del trabajo), prueba también el `.exe`.

---

## 6.9. Paso 8 — Escribir las novedades y publicar

1. En el borrador, pulsa el **lápiz** (Edit).
2. Revisa el texto. Para la primera versión, algo así:

   ```markdown
   ## Descargas
   (la tabla que ya viene)

   ## Novedades

   Primera versión pública de simonides-md:

   - Inicio de sesión con GitHub y elección o creación de repositorio de notas.
   - Visor de Markdown con enlaces [[wiki]], vistas previas al pasar el ratón, callouts, Mermaid, resaltado de código, imágenes e índice.
   - Editor lado a lado con guardado automático.
   - Pestañas con historial, vista de grafo.
   - Sincronización con Git (manual, al abrir y opcionalmente cada N minutos).
   ```

3. Cambia en la tabla `X.Y.Z` por `0.1.0`.
4. Asegúrate de que **"Set as the latest release"** está marcado.
5. Pulsa **Publish release**.

🎉 **simonides-md ya está publicada.** Cualquiera puede descargarla en:

```
https://github.com/<tu-usuario>/simonides-md/releases/latest
```

Ese enlace siempre lleva a la última versión publicada. Es el que debes compartir.

---

## 6.10. Paso 9 — El README con enlace de descarga

Si aún no lo has hecho, copia [`plantillas/README-publico.md`](plantillas/README-publico.md) sobre el `README.md` de la raíz, cambia `<tu-usuario>`, y súbelo:

```bash
cp docs/publicacion/plantillas/README-publico.md README.md
# edita README.md y cambia <tu-usuario>
git add README.md
git commit -m "README con instrucciones de descarga"
git push
```

> [!NOTE]
> Esto **no** dispara una publicación nueva (no hay etiqueta nueva). Solo actualiza lo que se ve en la página del repo. Sí se ejecutará "Comprobaciones".

---

## 6.11. Si hay que repetir la publicación

Si algo falló, o descubres un error grave en el borrador **antes de publicarlo**:

1. Arregla el problema, commit y push a `main`.
2. Borra la Release en borrador (en GitHub: abre el borrador → **Delete**).
3. Borra la etiqueta, en local y en GitHub:

   ```bash
   git tag -d v0.1.0
   git push origin --delete v0.1.0
   ```

4. Vuelve a crearla sobre el commit nuevo y súbela:

   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```

> [!WARNING]
> Esto solo es aceptable **antes de publicar**. Una vez la versión es pública y alguien la ha descargado, **no reutilices** el número: publica `v0.1.1` con el arreglo. Las versiones publicadas no deben cambiar nunca.

### Alternativa: relanzar sin tocar etiquetas

Si el fallo fue algo pasajero (un error de red del runner, por ejemplo), basta con ir a la ejecución fallida en **Actions** y pulsar **Re-run failed jobs**.

---

## 6.12. Compartir

- Enlace directo: `https://github.com/<tu-usuario>/simonides-md/releases/latest`
- Dile a la gente que **lea las instrucciones de instalación** del README (por los avisos de seguridad).
- Pídeles que los errores los cuenten en **Issues** del repo: así los tienes organizados.

---

<small>← [5. GitHub Actions: los robots que comprueban y publican](05-github-actions.md) · [Índice](README.md) · [7. Avisos de seguridad y firma de código](07-avisos-de-seguridad-y-firma.md) →</small>

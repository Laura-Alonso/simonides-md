# Guía de publicación de simonides-md

Esta carpeta explica, paso a paso y sin dar nada por sabido, cómo convertir simonides-md (que ahora mismo solo funciona en tu ordenador con `pnpm tauri dev`) en una **aplicación que cualquiera puede descargar desde GitHub**, y cómo **publicar mejoras** de forma casi automática cada vez que cambies algo.

> [!NOTE]
> Puedes leer estos documentos con el propio simonides-md: son Markdown normal, y los enlaces entre ellos funcionan. También se ven bien directamente en GitHub.

> [!NOTE]
> La app se llamó **md-visor** hasta diciembre de 2026; ahora se llama **simonides-md**, por Simónides de Ceos, el inventor del palacio de la memoria. La carpeta del proyecto en tu Mac es `~/projects/simonides-md`.

## El objetivo final, en una imagen

```mermaid
flowchart LR
    A[Cambias código<br/>en tu Mac] --> B[git push<br/>a GitHub]
    B --> C[GitHub Actions<br/>comprueba que todo funciona]
    C --> D[Creas una etiqueta<br/>de versión v0.2.0]
    D --> E[GitHub Actions compila<br/>Mac y Windows]
    E --> F[Release en GitHub<br/>con los instaladores]
    F --> G[La gente descarga<br/>o recibe la actualización]
```

Cuando todo esté montado, publicar una versión nueva será, literalmente:

1. Cambiar el número de versión.
2. Escribir dos comandos (`git tag v0.2.0` y `git push --tags`).
3. Esperar unos 15–20 minutos y pulsar "Publicar" en GitHub.

## Orden de lectura

Léelos en orden la primera vez. Cada uno termina diciendo cuál es el siguiente.

| # | Documento | Qué aprenderás | ¿Obligatorio? |
|---|-----------|----------------|---------------|
| 1 | [Conceptos básicos](01-conceptos-basicos.md) | Qué significa "poner en producción" una app de escritorio, qué es compilar, qué es GitHub Actions, qué es una release… | Sí |
| 2 | [Preparar el proyecto](02-preparar-el-proyecto.md) | Arreglos pequeños antes de publicar (hay un fallo en `.gitignore`), la OAuth App de GitHub, la licencia | Sí |
| 3 | [Git y GitHub desde cero](03-git-y-github.md) | Convertir la carpeta en un repositorio git y subirlo a GitHub | Sí |
| 4 | [Compilar en tu Mac](04-compilar-en-tu-mac.md) | Generar el instalador a mano para entender qué se produce | Recomendado |
| 5 | [GitHub Actions](05-github-actions.md) | Automatizar las comprobaciones y la compilación en la nube | Sí |
| 6 | [Tu primera versión](06-tu-primera-version.md) | Publicar la v0.1.0 de principio a fin | Sí |
| 7 | [Avisos de seguridad y firma](07-avisos-de-seguridad-y-firma.md) | Por qué macOS y Windows dirán "app no verificada" y qué hacer | Sí (leer) |
| 8 | [Actualizaciones automáticas](08-actualizaciones-automaticas.md) | Que la app avise sola de que hay versión nueva y se actualice | Opcional, muy útil |
| 9 | [Lanzar mejoras día a día](09-lanzar-mejoras-dia-a-dia.md) | El flujo de trabajo habitual: ramas, pull requests, publicar | Sí |
| 10 | [Versiones y registro de cambios](10-versiones-y-changelog.md) | Qué número de versión poner y cómo contar qué ha cambiado | Sí |
| 11 | [Problemas frecuentes](11-problemas-frecuentes.md) | Qué hacer cuando algo falla | Consulta |
| 12 | [Glosario](12-glosario.md) | Todas las palabras raras, explicadas | Consulta |

## Plantillas listas para copiar

En la carpeta [`plantillas/`](plantillas/) hay archivos que puedes copiar tal cual al proyecto:

- [`plantillas/release.yml`](plantillas/release.yml): el "robot" que compila y publica las versiones. Va en `.github/workflows/`.
- [`plantillas/ci.yml`](plantillas/ci.yml): el "robot" que comprueba cada cambio (tests, tipos). Va en `.github/workflows/`.
- [`plantillas/CHANGELOG.md`](plantillas/CHANGELOG.md): plantilla para el registro de cambios. Va en la raíz del proyecto.
- [`plantillas/README-publico.md`](plantillas/README-publico.md): un README pensado para quien llega a tu repositorio y quiere descargar la app.

## Resumen ultracorto (para cuando ya lo hayas hecho una vez)

```bash
# 1. Trabajar
git switch -c mejora-x          # rama nueva
# ...cambios...
git add -A && git commit -m "Añade X"
git push -u origin mejora-x     # luego abre el pull request en GitHub y fusiónalo

# 2. Publicar versión
git switch main && git pull
# sube la versión en package.json y src-tauri/Cargo.toml (ver doc 10)
git commit -am "Versión 0.2.0"
git tag v0.2.0
git push && git push --tags
# en GitHub → Releases → revisa el borrador → Publish release
```

## Antes de empezar: qué necesitas

- Tu cuenta de GitHub (ya la tienes; `gh` está instalado y con sesión iniciada en tu Mac).
- El proyecto funcionando en local con `pnpm tauri dev` (ya lo tienes).
- Unas 2–3 horas para la primera vez. Después, publicar una versión lleva 5 minutos de tu tiempo.
- **Dinero: 0 €** para lo básico. Solo la firma oficial de Apple/Windows cuesta dinero, y es opcional (ver [doc 7](07-avisos-de-seguridad-y-firma.md)).

> [!TIP]
> Si en algún paso te atascas, puedes pedirle a Claude Code algo como "estoy en el paso 3 del documento 05-github-actions.md y me sale este error: …". Tener la guía en el propio proyecto le da todo el contexto.

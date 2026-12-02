# 4. Compilar en tu Mac

Este paso es **opcional pero muy recomendable**: compilar la app a mano una vez te enseña qué produce exactamente el proceso y te permite comprobar que funciona **antes** de automatizarlo. Si algo falla aquí, también fallará en GitHub Actions, y aquí es mucho más fácil investigarlo.

---

## 4.1. `tauri dev` vs. `tauri build`

| | `pnpm tauri dev` | `pnpm tauri build` |
|---|------------------|--------------------|
| Para qué | Desarrollar | Publicar |
| Velocidad de compilación | Rápida | Lenta (optimiza al máximo) |
| Recarga al guardar | Sí | No |
| Resultado | Una ventana temporal | Un instalador (`.dmg`) y una app (`.app`) |
| Herramientas de desarrollador (clic derecho → Inspeccionar) | Sí | No |
| Rendimiento | Normal | El mejor |

`tauri build` usa el perfil `[profile.release]` de `src-tauri/Cargo.toml`, que ya está configurado para producir un binario pequeño (`lto = true`, `strip = true`, `opt-level = 3`…). Por eso tarda más.

---

## 4.2. Compilar

En la terminal, desde la carpeta del proyecto:

```bash
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
SIMONIDESMD_GITHUB_CLIENT_ID=<tu-client-id> pnpm tauri build
```

- La primera línea hace que la terminal encuentre Rust (está explicado en `CLAUDE.md`).
- `SIMONIDESMD_GITHUB_CLIENT_ID=… ` delante del comando le pasa el Client ID **solo a ese comando**. Recuerda: queda grabado dentro de la app (ver [2.5](02-preparar-el-proyecto.md#25--imprescindible-la-oauth-app-de-github-el-client-id)).

Qué verás:

1. `Running beforeBuildCommand pnpm build` → Vite genera la interfaz en `build/`.
2. `Compiling …` muchas líneas → Cargo compila Rust. **La primera vez puede tardar 5–15 minutos.** Las siguientes, menos.
3. `Bundling simonides-md.app` y `Bundling simonides-md_0.1.0_aarch64.dmg` → empaqueta.
4. `Finished 2 bundles at:` y las rutas.

---

## 4.3. Dónde está el resultado

```
src-tauri/target/release/bundle/
├── macos/
│   └── simonides-md.app                  ← la aplicación
└── dmg/
    └── simonides-md_0.1.0_aarch64.dmg    ← el instalador para repartir
```

- `aarch64` significa "para Mac con chip Apple (M1/M2/M3/M4…)".
- Puedes abrir la carpeta en Finder con:

  ```bash
  open src-tauri/target/release/bundle/dmg
  ```

---

## 4.4. Probarla como lo haría una usuaria

1. Haz doble clic en el `.dmg`. Se abre una ventana con el icono de simonides-md y un acceso a **Aplicaciones**.
2. Arrastra simonides-md a **Aplicaciones**.
3. Expulsa el disco (icono de expulsar en Finder).
4. Abre simonides-md desde Launchpad o desde la carpeta Aplicaciones.

Comprueba lo importante:

- [ ] Arranca y se ve bien (fuentes, colores, modo oscuro).
- [ ] **"Iniciar sesión con GitHub"** funciona (si falla con "client ID is not configured", no se pasó bien la variable).
- [ ] Puedes elegir un repo, abrir notas, ver imágenes, diagramas Mermaid.
- [ ] Editar y sincronizar funciona.
- [ ] Cerrar la ventana funciona (aquí se nota si faltan los permisos de `capabilities/default.json`).

> [!NOTE]
> Esta app **sí abrirá sin avisos** en tu Mac, porque la has compilado tú: macOS solo pone la "marca de cuarentena" a lo que se **descarga de internet**. Cuando la descargues desde GitHub verás los avisos explicados en el [documento 7](07-avisos-de-seguridad-y-firma.md). No te asustes.

---

## 4.5. (Opcional) Compilar también para Mac Intel

Tu Mac produce por defecto la versión para chip Apple. Para generar una versión **universal** (funciona en Apple e Intel, pesa el doble):

```bash
rustup target add x86_64-apple-darwin
SIMONIDESMD_GITHUB_CLIENT_ID=<tu-client-id> pnpm tauri build --target universal-apple-darwin
```

El resultado estará en `src-tauri/target/universal-apple-darwin/release/bundle/`.

No necesitas hacerlo a mano: el robot del [documento 5](05-github-actions.md) generará ambas versiones (Apple e Intel) por separado.

---

## 4.6. ¿Y Windows?

Desde un Mac **no** se puede generar el instalador de Windows de forma fiable. Para eso usaremos un ordenador Windows en la nube de GitHub Actions ([documento 5](05-github-actions.md)).

Si tienes acceso a un PC con Windows, podrías compilar allí instalando Rust, Node, pnpm y las "Build Tools" de Visual Studio, pero **no hace falta**: es exactamente lo que hará el robot por ti.

---

## 4.7. ¿Puedo repartir este `.dmg` directamente?

Técnicamente sí (por email, Drive…), pero **no es lo recomendable**:

- Solo sirve para Mac con chip Apple.
- No hay un sitio oficial con versiones, notas y descargas.
- Cada vez tendrías que compilar a mano.

Para eso montamos las Releases automáticas.

---

## 4.8. Limpiar espacio

La carpeta `src-tauri/target` crece mucho (ya ocupa unos 5,5 GB). Si necesitas espacio:

```bash
cd src-tauri && cargo clean && cd ..
```

Se regenera sola en la siguiente compilación (que será lenta otra vez). Está en `.gitignore`, así que nunca se sube a GitHub.

---

<small>← [3. Git y GitHub desde cero](03-git-y-github.md) · [Índice](README.md) · [5. GitHub Actions: los robots que comprueban y publican](05-github-actions.md) →</small>

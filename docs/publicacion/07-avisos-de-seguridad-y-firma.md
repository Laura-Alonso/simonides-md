# 7. Avisos de seguridad y firma de código

Cuando alguien descargue simonides-md e intente abrirla, **macOS y Windows mostrarán avisos de seguridad**. Es normal en apps pequeñas que no pagan por la firma oficial. Este documento explica por qué pasa, cómo abrir la app igualmente, cómo reducir el problema gratis y cuánto cuesta eliminarlo del todo.

---

## 7.1. ¿Por qué pasa?

Los sistemas operativos quieren proteger a la gente de programas maliciosos. Su estrategia: **firmas digitales**.

- Un desarrollador se **identifica** ante Apple o ante una autoridad certificadora (con DNI, empresa, pago…).
- Recibe un **certificado** con el que "firma" sus programas. La firma garantiza: "este programa lo hizo esta persona y nadie lo ha modificado después".
- En Mac, además, Apple **notariza** el programa: lo escanea en busca de malware y le pone un sello.

Una app **sin firma** no es peligrosa por sí misma: simplemente el sistema **no sabe** quién la hizo, y te lo advierte.

---

## 7.2. Qué verá la gente en macOS (sin firma)

Al abrir la app descargada, uno de estos dos mensajes:

**A)** "No se ha podido abrir «simonides-md» porque Apple no puede comprobar si contiene software malicioso."

**B)** "«simonides-md» está dañado y no se puede abrir. Deberías moverlo a la Papelera." ← más alarmante; pasa en Mac con chip Apple si la app no tiene **ninguna** firma. Lo evitamos con la firma *ad-hoc* del [paso 7.4](#74-gratis-firma-ad-hoc-en-macos-recomendado).

### Cómo abrirla igualmente (caso A) — macOS 15 Sequoia y posteriores

1. Intenta abrir simonides-md. Aparece el aviso: pulsa **Hecho** (no "Mover a la papelera").
2. Abre **Ajustes del Sistema → Privacidad y seguridad**.
3. Baja hasta la sección **Seguridad**. Verás: *"Se ha bloqueado «simonides-md» para proteger tu Mac"*. Pulsa **Abrir igualmente**.
4. Introduce tu contraseña o usa Touch ID.
5. Vuelve a abrir simonides-md y pulsa **Abrir igualmente** en el último aviso.

Solo hace falta **la primera vez**. Las siguientes se abre normal.

> [!NOTE]
> En macOS 14 Sonoma y anteriores bastaba con **clic derecho sobre la app → Abrir → Abrir**. En versiones recientes Apple eliminó ese atajo.

### Si sale "está dañado" (caso B)

Abrir la **Terminal** y ejecutar (después de haber arrastrado la app a Aplicaciones):

```bash
xattr -cr /Applications/simonides-md.app
```

Esto quita la "marca de cuarentena" que macOS pone a lo descargado. Después se abre sin más avisos.

---

## 7.3. Qué verá la gente en Windows (sin firma)

Al ejecutar `simonides-md_0.1.0_x64-setup.exe`:

> **Windows protegió su PC**
> Microsoft Defender SmartScreen impidió el inicio de una aplicación no reconocida.

### Cómo abrirla igualmente

1. Pulsa el texto **Más información** (es un enlace, debajo del mensaje).
2. Aparece un botón **Ejecutar de todas formas**. Púlsalo.
3. El instalador sigue normal.

Además, el navegador (Edge, Chrome) puede avisar al descargar ("no se descarga habitualmente"). Hay que pulsar **⋯ → Conservar**.

> [!WARNING]
> En algunos Windows 11 recién instalados está activado **"Control inteligente de aplicaciones"** (*Smart App Control*), que bloquea las apps sin firma **sin opción** de ejecutarlas. Quien lo tenga activado tendría que desactivarlo en **Seguridad de Windows → Control de aplicaciones y navegador**. Es poco frecuente, pero conviene saberlo si alguien te dice "no me deja de ninguna manera".

> [!TIP]
> SmartScreen funciona por **reputación**: cuantas más personas descargan y ejecutan un archivo sin problemas, menos avisa. Pero cada versión nueva empieza de cero si no está firmada.

---

## 7.4. Gratis: firma *ad-hoc* en macOS (recomendado)

Una firma **ad-hoc** es una firma "sin identidad": no dice quién eres, pero sí garantiza que la app no se ha corrompido. En Mac con chip Apple **evita el mensaje "está dañado"** (caso B), dejando solo el aviso normal (caso A), que es más fácil de saltar.

En `src-tauri/tauri.conf.json`, dentro de `"bundle"`, añade:

```json
"bundle": {
  ...
  "macOS": {
    "signingIdentity": "-"
  }
}
```

El guion `"-"` significa "ad-hoc". Haz commit y push; la próxima versión ya saldrá así.

---

## 7.5. Opciones para eliminar los avisos del todo (de pago)

| | macOS | Windows |
|---|-------|---------|
| **Qué necesitas** | Apple Developer Program | Un certificado de firma de código |
| **Coste aproximado** | 99 USD/año | Desde ~10 USD/mes (Azure Artifact Signing, antes "Trusted Signing") hasta 200–500 €/año (certificados OV/EV clásicos) |
| **Requisitos** | Apple ID, verificación de identidad | Verificación de identidad o empresa; algunos servicios exigen antigüedad o solo admiten ciertos países |
| **Resultado** | Sin ningún aviso (firmada + notarizada) | Sin aviso de SmartScreen (inmediato con algunos certificados, tras ganar reputación con otros) |

**Recomendación para empezar**: **no pagues nada todavía**. Publica sin firma (con ad-hoc en Mac), explica los pasos en el README (la [plantilla](plantillas/README-publico.md) ya lo hace) y, si la app gana usuarios, plantéate firmarla. Lo primero que compensa es **Apple**, porque los avisos de macOS son los más disuasorios.

---

## 7.6. Cómo firmar en macOS con cuenta de desarrollador (resumen)

Solo si decides pagar el Apple Developer Program. Pasos generales (la documentación oficial está en <https://v2.tauri.app/distribute/sign/macos/>):

1. **Inscríbete** en <https://developer.apple.com/programs/> (99 USD/año). La aprobación puede tardar de horas a días.
2. **Crea un certificado "Developer ID Application"**:
   - Abre **Acceso a Llaveros** → menú *Acceso a Llaveros → Asistente para certificados → Solicitar un certificado de una autoridad de certificación…* → guarda el `.certSigningRequest` en disco.
   - En <https://developer.apple.com/account/resources/certificates/add> elige **Developer ID Application**, sube ese archivo, descarga el `.cer` y haz doble clic para instalarlo.
3. **Expórtalo como `.p12`**: en Acceso a Llaveros → *Mis certificados*, clic derecho sobre "Developer ID Application: Tu Nombre (TEAMID)" → **Exportar** → formato `.p12` con una contraseña.
4. **Conviértelo a texto (base64)** para guardarlo como secreto:

   ```bash
   base64 -i certificado.p12 | pbcopy
   ```

   (queda copiado en el portapapeles).
5. **Crea una contraseña de aplicación** en <https://account.apple.com> → *Inicio de sesión y seguridad* → *Contraseñas específicas de app*.
6. **Guarda los secretos** en GitHub (**Settings → Secrets and variables → Actions → Secrets → New repository secret**):

   | Secreto | Valor |
   |---------|-------|
   | `APPLE_CERTIFICATE` | El texto base64 del paso 4 |
   | `APPLE_CERTIFICATE_PASSWORD` | La contraseña del `.p12` |
   | `APPLE_SIGNING_IDENTITY` | `Developer ID Application: Tu Nombre (TEAMID)` (exactamente como sale en Llaveros) |
   | `APPLE_ID` | El email de tu Apple ID |
   | `APPLE_PASSWORD` | La contraseña de aplicación del paso 5 |
   | `APPLE_TEAM_ID` | Tu Team ID (10 caracteres, en developer.apple.com → Membership) |
   | `KEYCHAIN_PASSWORD` | Cualquier contraseña inventada (se usa para un llavero temporal en el runner) |

7. En `.github/workflows/release.yml`, **descomenta** las líneas `APPLE_…` y `KEYCHAIN_PASSWORD`.
8. En `tauri.conf.json`, **quita** el `"signingIdentity": "-"` del paso 7.4 (ahora la identidad viene del secreto).

Tauri firmará y notarizará automáticamente. La compilación de Mac tardará unos minutos más (la notarización espera la respuesta de Apple).

> [!CAUTION]
> Borra el `.p12` y el `.cer` de tu carpeta de descargas después de guardarlos como secretos, y **nunca** los subas al repositorio.

---

## 7.7. Firmar en Windows (resumen)

Es más variable porque depende del proveedor. Las opciones habituales:

- **Azure Artifact Signing** (Microsoft, antes "Trusted Signing"): servicio en la nube, barato, se integra bien con GitHub Actions. Tiene requisitos de elegibilidad (país, antigüedad como organización o verificación individual) que conviene comprobar en su web.
- **Certificado OV/EV** de una autoridad (Sectigo, DigiCert, SSL.com…): desde 2023 se entregan en un dispositivo físico o servicio en la nube, lo que complica usarlos desde GitHub Actions.

Documentación oficial: <https://v2.tauri.app/distribute/sign/windows/>. Si llegas a este punto, pídele ayuda a Claude Code con el proveedor concreto que elijas.

---

## 7.8. ¿Y la seguridad de verdad?

Firmar no hace la app más segura; solo demuestra **quién** la hizo. Lo que sí importa para la seguridad de quienes usan simonides-md, y ya está bien resuelto en el diseño:

- El token de GitHub se guarda en el **llavero del sistema**, no en archivos.
- No hay *client secret* dentro de la app (flujo de dispositivo).
- Las rutas de notas se validan (`resolve()` rechaza `..`).
- El HTML de las notas se **sanea** con DOMPurify.

Mantén estas reglas al añadir funciones.

---

<small>← [6. Tu primera versión publicada](06-tu-primera-version.md) · [Índice](README.md) · [8. Actualizaciones automáticas](08-actualizaciones-automaticas.md) →</small>

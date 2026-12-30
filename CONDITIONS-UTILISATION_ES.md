# Condiciones de Uso — sav.app (Repair & After-Sales Service Platform)

Última actualización: 2026-12-30

Estas condiciones de uso ("las Condiciones") regulan el acceso y uso de la aplicación sav.app, una plataforma modular empresarial de SAV y reparación (en adelante "la Aplicación"), así como cualquier código, módulo o contenido distribuido con ella.

Al acceder a la Aplicación o utilizar su código, acepta estas Condiciones y la Licencia que figura a continuación. Si no acepta estas Condiciones, no está autorizado a utilizar la Aplicación.

## 1. Definiciones

- **Aplicación**: el código fuente completo, archivos, módulos, APIs, interfaz y datos de aplicación del proyecto sav.app, desplegado en un sitio web (p. ej. http://sav.local).
- **Usuario**: cualquier persona física o jurídica que utilice la Aplicación, incluyendo mediante una interfaz web (Back Office, POS, código QR, API pública).
- **Contribuyente**: cualquier persona que haya enviado código, un módulo o documentación al proyecto sav.app en su forja GitHub (https://github.com/Planducteur/savapp).
- **Licencia**: la Licencia MIT, referenciada en el archivo `LICENSE` en la raíz del proyecto.

## 2. Objeto

sav.app es una plataforma "enterprise-grade, modular" para la gestión de SAV, facturación y cajas POS/ESC-POS. Se basa en una arquitectura al estilo PrestaShop e integra módulos (formato `<technicalName>/manifest.json`), componentes PHP y Node.js/Express, una interfaz React y dependencias de código abierto.

## 3. Acceso a la Aplicación

La instalación se realiza mediante un script de instalación o un archivo `.zip`. La instalación configura parámetros (bases de datos, secretos, claves RSA/Ed25519, claves API) que no deben exponerse en el repositorio. La instalación debe realizarse en una infraestructura controlada.

La Aplicación expone puntos de entrada públicos (páginas web GET, formularios POST, API REST bajo `/api/...`) y funciones de autenticación (JWT mediante `jose`, sesiones, claves Ed25519). Todo uso debe realizarse a través de los canales previstos.

## 4. Licencia

La Aplicación se distribuye bajo la Licencia MIT (véase el archivo `LICENSE`). Usted conserva todos los derechos de propiedad intelectual sobre su contenido y libera a los autores del proyecto de derechos sobre el código proporcionado.

## 5. Condiciones de Uso

El Usuario se compromete a:

1. **Utilizar la Aplicación de conformidad con la ley aplicable** y las disposiciones del presente documento.
2. **No utilizarla con fines ilegales** ni eludir medidas de seguridad o restricción.
3. **No intentar comprometer** la seguridad de la Aplicación: acceso no autorizado, explotación de vulnerabilidades, consumo abusivo de recursos (ancho de banda, memoria, APIs externas como la API de Gemini).
4. **No proporcionar información falsa** durante la autenticación, creación de cuentas o ingreso de datos (clientes, facturas, POS).
5. **Respetar la propiedad intelectual**: el código, los módulos y la documentación siguen siendo propiedad de sus autores; cualquier reutilización requiere autorización de los titulares de derechos.
6. **No extraer ni redistribuir** artefactos de producción (ZIP de despliegue, archivos de configuración con secretos) sin autorización.
7. **No consultar** funciones de API pública (por ejemplo `GET /api/v1/wallet/pass/:provider`) con intención de enumeración o extracción no autorizada.

Las dependencias de código abierto (Express, React, jose, pg, mysql2, multer, qrcode, dotenv, jspdf, adm-zip, ws, @node-rs/argon2, lucide-react, motion, etc.) permanecen bajo sus respectivas licencias MIT/ISC/Apache.

## 6. Propiedad Intelectual

Los elementos del proyecto (código, módulos, documentación) están protegidos por el derecho de propiedad intelectual. La Licencia MIT concede únicamente los derechos descritos en el artículo 4.

## 7. Garantía y Limitación de Responsabilidad

La Aplicación se proporciona "tal cual", sin garantía de ningún tipo, expresa o implícita. Los autores del proyecto no garantizan que la Aplicación funcione sin errores, que no pierda datos o que permanezca disponible. La responsabilidad de los autores no podrá ser exigida por ningún daño indirecto o consecuencial, incluida la pérdida de datos, pérdida de negocio o daños resultantes del uso de la Aplicación.

## 8. Modificación de las Condiciones

Las Condiciones pueden ser modificadas. La versión en vigor es la publicada en el repositorio de GitHub (https://github.com/Planducteur/savapp). Los módulos instalados desde el archivo `.zip` conservan su propia licencia.

## 9. Contacto

Para cualquier pregunta sobre estas Condiciones: abra un issue en https://github.com/Planducteur/savapp o contacte al editor a través de la forja GitHub.

---
**Anexo — correspondencia con el proyecto real**

- Proyecto: sav.app — Repair & After-Sales Service Platform (metadata.json)
- Stack detectado: PHP (`index.php`, `classes/savappCore.php`, `api/index.php`, `.htaccess`), Node.js/Express (`server.ts`, `server/server-entry.ts`, controladores `AuthController`, `WalletController`, etc.), React, Vite; arquitectura tipo PrestaShop (`.htaccess`, módulos con `manifest.json`, hooks de eventos)
- Puntos de entrada públicos: formularios POST, API REST (`/api/v1/...`), código QR para wallets
- Secretos referenciados: `config/app-secret.key`, `config/ed25519-*.pem`, `config/webhook-secret.key`, `config/secrets-keyring.json`

**Cláusula específica — España (LOPDGDD / GDPR)**

- El tratamiento de datos personales se rige por el Reglamento General de Protección de Datos (GDPR) y la Ley Orgánica de Protección de Datos (LOPDGDD); derecho a acceder, rectificar y suprimir datos; el responsable del tratamiento debe llevar una política de privacidad; el Usuario no debe usar mal la Aplicación.

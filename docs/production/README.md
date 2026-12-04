# Publicación de UniShop V2

`unishop_dev` sigue siendo la base del entorno local. La copia aprobada de producción ya está en `unishop_prod` de Neon, proyecto `mute-night-87560654`, rama `production`. La carga certificó 39 tablas, 124 filas, 11 productos y 147 unidades. La publicación de la aplicación requiere aprobación del propietario.

## Servicios vinculados a GitHub

Ambos servicios apuntan a `danielfullstack/UniShop`, rama `main`.

| Servicio | Configuración observada | Pendiente para publicar |
| --- | --- | --- |
| [Render · unishop-backend](https://dashboard.render.com/web/srv-dc928vrm8hqs73b2kaog/settings) | Node. Raíz `ecommerce-backend`, instalación `npm ci`, inicio `npm start`. Auto-Deploy `On Commit`, vistas previas desactivadas. El último despliegue falló con `35e60d7`, donde `main` carece del backend. | Configurar variables, credenciales de servicio y ruta de salud `/api/v1/health/ready` antes de integrar a `main`. |
| [Netlify · unishop7](https://app.netlify.com/projects/unishop7/configuration/developer-settings) | Base `ecommerce-frontend`, comando `npm run build`, salida `ecommerce-frontend/dist`. Solo `main` genera branch deploys. Los PR contra `main` generan Deploy Previews. La publicación automática está bloqueada. | Guardar `VITE_API_URL` en el contexto Production y publicar manualmente el deploy aprobado cuando el backend esté disponible. |

El `netlify.toml` del repositorio fija Node 22 y la navegación SPA mediante `/*` → `/index.html`. En Render, `npm start` respeta el `PORT` del proveedor y escucha en `0.0.0.0` en producción. El arranque del backend no ejecuta migraciones. [Monorepos en Render](https://render.com/docs/monorepo-support) · [Configuración de Netlify](https://docs.netlify.com/build/configure-builds/file-based-configuration/)

## Variables de producción

Render aún carecía de variables y archivos secretos cuando se verificó el panel.

| Variable en Render | Valor o procedencia |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `22.23.5`, versión verificada localmente. El backend admite Node 22 desde 22.16.0. |
| `CORS_ORIGIN` | `https://unishop7.netlify.app` sin barra final, o el origen HTTPS exacto si se utiliza otro dominio público. |
| `DATABASE_URL` | Secreto. URL de `unishop_prod` para `unishop_neon_app` con `sslmode=verify-full` y `channel_binding=require`. Nunca usar el titular de migración. La conexión directa quedó probada con el backend. |
| `FIREBASE_PROJECT_ID` | `unishop-7be49` |
| `GOOGLE_APPLICATION_CREDENTIALS` | Si se usa un archivo de cuenta de servicio con ADC, `/etc/secrets/firebase-admin.json`. Cargarlo como archivo secreto de Render. Mantener los permisos existentes y el archivo fuera de Git. |
| `IMAGE_STORAGE_BUCKET` | `unishop-7be49.firebasestorage.app` |
| `IMAGE_STORAGE_ATTESTATION_KEY` | Secreto. Reutilizar la clave de atestación existente para que sigan validándose las imágenes migradas. |
| `CMS_WEB_ENABLED`, `CMS_PUBLICATION_ENABLED`, `CMS_COMMERCIAL_ENABLED` | Configurar `true` para servir la portada publicada y el CMS comercial ya migrado, tras verificar el arranque con las credenciales de producción. |
| `CHECKOUT_SIMULATION_ENABLED` | `false` por defecto. Usar `true` para la demostración universitaria. |
| `CHECKOUT_PRODUCTION_DEMO_ENABLED` | `false` por defecto. Producción requiere `true` en ambas variables para abrir el checkout simulado. |
| `CHECKOUT_SIMULATION_DELIVERY_FEE` | `10.00` para ofrecer delivery por S/ 10.00 en la demostración. Omitir para ofrecer solo recojo gratuito. |
| `DB_POOL_MAX` | Opcional. Valor predeterminado: `5`. |

El backend local conserva `unishop_dev` mediante su configuración privada `DB_*`. La configuración publicada no incluye las variables del entorno local. [Secretos en Render](https://render.com/docs/configure-environment-variables) · [TLS en Neon](https://neon.com/docs/connect/connect-securely)

En **Netlify**, añadir `VITE_API_URL=https://unishop-backend-1gx7.onrender.com/api/v1` a los ámbitos de compilación del contexto Production. La variable se incorpora al bundle durante el build. La configuración pública de Firebase Web ya está en el código. Confirmar que `unishop7.netlify.app` está autorizado en Firebase Authentication para iniciar sesión por Google. Para los Deploy Previews usar una API separada si se habilita una prueba de integración allí. [Variables de compilación de Netlify](https://docs.netlify.com/build/configure-builds/environment-variables/) · [Firebase Authentication](https://firebase.google.com/docs/auth/faq-and-troubleshooting)

## Secuencia de publicación autorizada

1. Subir `desarrollo/unishop-v2` al repositorio público de GitHub tras aprobar la publicación del historial de la rama. Revisar el PR hacia `main`. Un PR puede iniciar un Deploy Preview de Netlify.
2. Completar los ajustes de Render y Netlify antes de integrar. Los cambios de configuración y los commits de `main` pueden iniciar una compilación de Render. Netlify conserva su bloqueo de publicación hasta que se seleccione la versión aprobada.
3. Obtener aprobación para integrar a `main`. Tras el merge, comprobar `/api/v1/health/ready` del backend, el catálogo de los seis productos activos, la portada, las imágenes y el acceso administrativo con los roles existentes. Verificar el origen de CORS desde el dominio autorizado.
4. Revisar el deploy de Netlify con la URL de API de producción, incluidos los enlaces directos a `/catalogo` y `/perfil`. Publicar ese deploy cuando el backend esté operativo. Validar el inicio de sesión y las lecturas.

## Demostración universitaria de compra

1. Publicar la versión que admite `CHECKOUT_PRODUCTION_DEMO_ENABLED` después de aprobar el código. Mantener `NODE_ENV=production` en Render y la conexión existente a Neon. No se requieren migraciones, claves de pasarela ni variables nuevas en Netlify. Publicar el build del frontend para mostrar los avisos de simulación actualizados.
2. En Render → unishop-backend → Environment, guardar `CHECKOUT_SIMULATION_ENABLED=true`, `CHECKOUT_PRODUCTION_DEMO_ENABLED=true` y, si se ofrece delivery, `CHECKOUT_SIMULATION_DELIVERY_FEE=10.00`. Desplegar con los valores guardados. Con solo una de las dos variables en `true`, el checkout permanece deshabilitado y el servidor puede arrancar.
3. Comprobar por lectura `/api/v1/health/ready` y, con una sesión de cliente activa, `GET /api/v1/checkout`. Esperar `habilitado: true` y los métodos simulados activos. Reservar las pruebas de creación de pedidos y pagos para PostgreSQL descartable.
4. Para cerrar la demostración, poner `CHECKOUT_PRODUCTION_DEMO_ENABLED=false` y volver a desplegar. Si se vuelve al código anterior, poner también `CHECKOUT_SIMULATION_ENABLED=false` antes del despliegue para evitar el bloqueo de arranque anterior. Los pedidos y su historial quedan disponibles para consulta.

Stripe, PayPal y Yape identifican resultados simulados en UniShop. El flujo no se comunica con pasarelas ni acepta datos bancarios. Una compra de demostración confirmada por un cliente registra el pedido y el pago simulado en la base conectada. La aprobación descuenta existencias y queda reflejada en el inventario y los informes. Habilitar la demostración en el sitio público permite estas operaciones a cualquier cliente autenticado con una cuenta activa. [Configuración de variables en Render](https://render.com/docs/configure-environment-variables)

## Base de datos y alcance

El respaldo, la restauración y el manifiesto de migración ya fueron validados. Los respaldos, el SQL con datos del catálogo y los informes con evidencia privada se conservan fuera del repositorio. La publicación utiliza el conjunto aprobado en Neon y no requiere ejecutar otra importación.

La propuesta 011 y sus pruebas se conservaron en la rama local `pendiente/unishop-v2-recibos-011`. La versión de publicación conserva los recibos JSONB de la 010 y su límite de 512 recibos por carrito. La limpieza del historial autenticado continúa como propuesta independiente y requiere autorización de permisos.

## Errores, seguridad y dependencias

- Producción exige `DATABASE_URL`, TLS verificado, Firebase project ID y CORS HTTPS. El emulador de Auth está limitado a `NODE_ENV=test` y loopback.
- Express usa Helmet, CORS de origen exacto, límite JSON de 32 KiB y respuestas de error saneadas. Las rutas administrativas vuelven a verificar token Firebase, estado activo y rol PostgreSQL `ADMINISTRADOR`; la interfaz no es la barrera de autorización.
- Firebase revoca tokens en rutas protegidas. Storage se consulta/escribe desde el Adapter del backend y no expone HMAC, generaciones ni referencias privadas.
- No hay imports activos de Firestore en `src` ni en los scripts activos; se retiró la configuración muerta `VITE_CATALOG_SOURCE`, el módulo de bandera experimental y la lectura directa de Firestore en el importador archivado. El paquete cliente `firebase` aún trae `@firebase/firestore`; `firebase-admin`, necesario para verificar Auth en backend, trae `@google-cloud/firestore` de forma transitiva. El cliente conserva un override de gRPC. La auditoría actual es 0; no se sustituyó el SDK mantenido ni se retiraron paquetes transitivos sin validar compatibilidad de Auth/Storage.
- `.gitignore` excluye `.env`, credenciales JSON, claves, ADC y respaldos. La inspección de Git debe repetirse antes de cada commit/deploy.
- Falta una política central de rate limiting distribuida para varios procesos. Configurarla en el proveedor o añadir una solución compartida antes de exponer endpoints sensibles; limitar localmente en memoria no sería correcto en varias instancias.

## SonarQube

UniShop V2 tiene dos análisis en SonarQube Community Build local. El análisis final devolvió Quality Gate `OK` en `Sonar way`. El [informe de calidad](./sonarqube.md) registra las métricas, regresiones, alcance del análisis y pasos para repetirlo.

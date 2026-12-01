# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## React Compiler

The React Compiler is not enabled on this template. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## Autenticación UniShop V2

El frontend usa Firebase Authentication para iniciar sesión, registrar cuentas y recuperar contraseñas. Tras la verificación del correo, consulta `/auth/me`. Solo llama a `/auth/sync` cuando el backend confirma que falta el perfil. El backend resuelve el rol comercial en PostgreSQL. El cliente pide el ID token al SDK cuando hace una petición a la API y lo envía como Bearer. UniShop no guarda una copia del token ni un rol en el almacenamiento local.

### Prueba local desde el navegador

1. Inicia el backend con Node.js 22 desde `ecommerce-backend` mediante `npm start`. Comprueba que `http://127.0.0.1:3000/api/v1/health/ready` devuelve HTTP 200 y que `CORS_ORIGIN` en su entorno es `http://localhost:5173`.
2. Desde `ecommerce-frontend`, ejecuta:

   ```sh
   npm ci
   test -e .env.local || cp .env.example .env.local
   npm run dev -- --host localhost --strictPort
   ```

   Comprueba en el archivo privado `.env.local` que `VITE_API_URL=http://127.0.0.1:3000/api/v1`. Reinicia Vite tras cambiarla. Este valor es público y se incorpora durante la compilación. El despliegue debe usar la URL HTTPS de su API. El frontend carece de variables para credenciales de Firebase Admin.
3. Abre `http://localhost:5173/login` e inicia sesión con una cuenta de Firebase que puedas usar para la prueba. Si el correo todavía no se ha verificado, abre el enlace de Firebase y vuelve a UniShop para pulsar **Ya verifiqué mi correo**. La pantalla permite reenviar el enlace.
4. Abre **Perfil**, edita el nombre y teléfono y recarga. En la pestaña **Red** del navegador puedes comprobar los estados HTTP de `GET /auth/me`, `POST /auth/sync` y `PATCH /users/me`. Una cuenta ya sincronizada recupera su perfil con GET. Mantén fuera de capturas y mensajes la cabecera Authorization.
5. Si quieres confirmar el registro directamente en PostgreSQL, abre una sesión de lectura con `psql -X -W -h 127.0.0.1 -p 5432 -U unishop_dev_app -d unishop_dev`. Usa el UID de la cuenta de pruebas que aparece en Firebase Console → Authentication → Usuarios.

   ```sql
   \prompt 'UID de la cuenta de pruebas: ' profile_uid
   SELECT u.id_usuario, r.nombre AS rol, u.estado,
          u.telefono IS NOT NULL AS tiene_telefono, u.fecha_actualizacion
   FROM public.usuarios AS u
   JOIN public.roles AS r USING (id_rol)
   WHERE u.firebase_uid = :'profile_uid';
   ```

6. Cierra sesión y comprueba que `/perfil` vuelve al acceso. Un cliente normal recibe la pantalla de acceso denegado en `/admin` y `/admin-fb`. Si detienes el backend, recarga una ruta protegida y comprueba que pide reintentar la confirmación antes de mostrar el perfil o el panel.

Las direcciones de envío y el historial simulado continúan en el navegador. El nombre y el teléfono del perfil se guardan en PostgreSQL. El catálogo sigue usando Firestore.

### Límite de la protección administrativa

La protección de rutas de React mejora la navegación. Las escrituras que aún realiza el navegador se rigen por las reglas de Firebase de cada servicio. `AdminDashboard.jsx` usa `FirebaseProductRepository` para altas, cambios, borrados y stock. `AdminDashboardFB.jsx` usa Firestore directamente para altas, cambios y borrados, y Firebase Storage para cargar imágenes. El checkout anterior también conserva su ajuste de stock en Firestore. Revisa las reglas vigentes en un proyecto de pruebas antes de confiar en estos flujos y traslada la autorización de las escrituras comerciales al backend cuando se migre el catálogo. Esta fase conserva las reglas y los proveedores actuales.

## Catálogo PostgreSQL experimental

Inicia Express con su configuración habitual. Comprueba el catálogo público en `http://127.0.0.1:3000/api/v1/productos`. Si el destino es `unishop_dev`, verás los productos de prueba ya publicados en esa base. El modo experimental no requiere la propuesta 003.

Desde esta carpeta, inicia Vite con la configuración explícita:

```sh
VITE_CATALOG_SOURCE=postgres VITE_API_URL=http://127.0.0.1:3000/api/v1 \
  npm run dev -- --host localhost --strictPort
```

Abre `http://localhost:5173/productos`. Prueba la búsqueda por nombre, marca o SKU, los filtros, el orden, la paginación y una tarjeta con galería. En este modo, las rutas de carrito, favoritos, checkout y administración quedan bloqueadas. Si la API falla, se muestra el error y la aplicación no mezcla resultados de Firestore. Al retirar `VITE_CATALOG_SOURCE=postgres` y reiniciar Vite vuelves al modo habitual. Las compilaciones de producción conservan Firestore.

Los IDs de Firestore todavía aparecen en el repositorio legado, tarjetas y modal, paneles administrativos, favoritos por cuenta, carritos locales, referencias del checkout y artículos de pedidos históricos. Las claves de React pueden usar cualquiera de las dos fuentes durante una vista, pero los datos persistidos y las escrituras requieren una correspondencia explícita. El modo experimental separa sus filtros y mantiene intactos los datos del modo habitual.

Si salud responde 200 y `/api/v1/productos` devuelve 404 con `NOT_FOUND`, reinicia Express desde `ecommerce-backend`. El proceso debe cargar las rutas del catálogo antes de recargar la página.

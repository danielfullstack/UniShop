# React + Vite

> Guía vigente de configuración, importación y preparación de despliegue: [`docs/production/README.md`](../docs/production/README.md). Las notas de fases históricas más abajo se conservan como contexto; no cambies el origen de datos mediante `VITE_CATALOG_SOURCE`.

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

El perfil, catálogo, carrito, favoritos, checkout, pedidos y recomendaciones usan la API y PostgreSQL. Firebase Authentication mantiene la sesión; Firestore no se importa desde el código activo.

### Panel administrativo unificado

Entra en `/admin` con una cuenta activa cuyo rol sea `ADMINISTRADOR` en PostgreSQL. El panel consulta Express y `/admin-fb` redirige al mismo panel. Las escrituras que afecten pedidos, pagos o inventario se prueban únicamente en bases descartables.

La galería de imágenes usa Express y el Adapter de Firebase Storage. El cliente no accede directamente al bucket.

## Catálogo y API actuales

Inicia Express y Vite con los pasos de autenticación anteriores. `/catalogo` consulta productos y filtros en el backend; la ficha y los medios gestionados también se sirven desde Express. El carrito, el checkout simulado y el historial de pedidos comparten PostgreSQL como fuente. El navegador no descarga el catálogo completo para filtrar y no usa Firestore como fallback comercial.

## Inicio comercial 4D.1 y 4D.2

La portada `/`, el listado `/catalogo` y la ficha `/catalogo/:id` leen el catálogo publicado mediante `VITE_API_URL`. Utilizan `GET /categorias`, `GET /productos` y `GET /productos/:id`. El listado conserva los filtros en la URL. `marca` aplica coincidencia exacta sin distinción de mayúsculas. `oferta=true` requiere stock positivo y precio anterior superior al actual. Las imágenes gestionadas se leen desde las rutas de Express.

La portada presenta categorías, ofertas y marcas según los datos disponibles. Los destacados son una selección general de publicaciones recientes. Los banners editoriales de `src/store/editorialContent.js` utilizan fotografías ilustrativas originales y enlaces al catálogo. La sección de ofertas carece de cuenta atrás mientras no haya una campaña programada. El footer muestra rutas existentes de información y ayuda de cuenta. Los datos de contacto, redes y políticas comerciales necesitan contenido confirmado para publicarse.

El catálogo PostgreSQL es de consulta. Los accesos globales a favoritos y carrito conservan las funcionalidades heredadas cuando están habilitadas. Las fichas PostgreSQL aún carecen de acciones de compra o favoritos. `/productos` conserva su configuración previa y la suscripción del catálogo heredado se inicia solo al entrar en una ruta que la utiliza.

### Futuro CMS comercial 4D.4

El proveedor editorial podría servir una representación publicada desde `GET /api/v1/inicio`. Una respuesta incluiría la revisión del contenido y secciones ordenadas con elementos discriminados por tipo, por ejemplo `carrusel`, `banners`, `categorias`, `marcas` y `productos`. Cada elemento de carrusel recibe `id`, `order`, `kicker`, `title`, `subtitle`, `action`, `target` e `image`. La imagen incluye las variantes `desktop` y `mobile` y su texto alternativo. El componente ya recibe su contenido por propiedades y valida el destino interno.

| Entidad propuesta | Campos principales |
| --- | --- |
| Revisión de portada | Revisión, estado editorial, autor de la revisión, fecha de publicación |
| Sección y elemento | Tipo, orden, visibilidad, ventana de vigencia, título, descripción, acción y destino |
| Selección comercial | Referencias a productos o categorías, orden y visibilidad. Marcas de catálogo validadas |
| Recurso | Variante, texto alternativo, dimensiones, formato, bucket, objeto, generación y atestación |
| Campaña | Inicio, fin, estado y vínculos a elementos. Cualquier oferta utiliza datos de precio aprobados |

Rutas administrativas propuestas bajo `/api/v1/admin/inicio` para leer borradores, editar con versión, reordenar, previsualizar y publicar una revisión explícita. Una revisión visible filtra elementos programados con la hora del servidor, limita sus destinos a rutas admitidas y excluye productos que ya no estén activos. Las imágenes servirían por Express con referencias gestionadas, atestación, precondiciones de generación y protección de objetos compartidos de la galería. La publicación de una revisión debe ser atómica. La API pública puede devolver un `ETag` de la revisión efectiva, considerando el próximo cambio de vigencia. Esta fase prepara el contrato de componentes y no cambia el esquema.

### Validación y rendimiento

Ejecuta `npm run lint`, `npm run build` y `node --test test/*.test.mjs`. Para la revisión visual configura `VITE_API_URL` con un backend aislado, una cuenta en Auth Emulator y un catálogo sintético con productos activos, reservados, con stock y agotados. Prueba las rutas comerciales en Chromium a 320, 360, 390, 768, 1024, 1440 y 1920 px. Comprueba controles de carrusel con teclado y movimiento reducido, menú de categorías, búsqueda, precios, imágenes, sesión y ausencia de desplazamiento horizontal del documento.

Las mediciones de 4C/4D que siguen son líneas base históricas, no el resultado de la auditoría de esta fase. Las rutas comerciales y administrativas se cargan bajo demanda donde están configuradas. El código activo no contiene imports Firestore; Analytics se importa de forma diferida en producción.

## Catálogo y detalle 4D.3

La ruta `/catalogo` consulta doce productos por página. La búsqueda, los filtros y el orden se aplican en Express y PostgreSQL. La URL conserva `q`, `categoria`, `marca`, `precioMin`, `precioMax`, `disponibilidad`, `oferta`, `orden` y `pagina`. Aplicar filtros, buscar o cambiar el orden vuelve a la página inicial. Regresar o recargar conserva la selección de la URL. La búsqueda se envía al confirmar y las solicitudes obsoletas se cancelan. El panel móvil puede abrirse desde el teclado y cerrarse con Escape.

- `GET /api/v1/marcas` devuelve `{data: [{nombre}]}` con marcas no vacías de productos activos, sin duplicados que difieran solo en mayúsculas o espacios exteriores.
- `GET /api/v1/productos` mantiene su contrato de filtros, resultados y metadatos de paginación. La vista combina los filtros existentes y sus consultas usan parámetros.
- `GET /api/v1/productos/:id` agrega `relacionados` con hasta cuatro productos. Cada resultado requiere una relación activa y un producto destino publicado. El detalle obtiene ambas partes en la misma consulta. Los productos inexistentes o reservados conservan HTTP 404.
- Las referencias canónicas de Storage se convierten a rutas públicas de Express. Se omiten alias de objetos gestionados, URLs firmadas y metadatos internos de las especificaciones. Las imágenes públicas heredadas sin credenciales conservan el contrato existente.

La ficha proporciona miniaturas, ampliación en un diálogo nativo con Escape y foco de retorno, SKU, disponibilidad y campos legibles para especificaciones anidadas. La cantidad representa una consulta local limitada al stock. No se envía a un carrito ni reserva unidades.

Para probar el flujo visual, utiliza Auth Emulator, Storage simulado y PostgreSQL descartable con más de doce productos publicados, marcas, un producto agotado, algún producto reservado, dos fotos en una ficha y relaciones activas e inactivas. Comprueba la URL al aplicar filtros, el cambio de orden, la paginación, el regreso del foco al cerrar la galería, una ficha 404 y la recuperación al restablecer la conexión.

La regresión de navegador reside en `test/storefront.browser.mjs`. Invoca `verifyStorefrontLayout(page, { origin, productId, name, width })` con la ficha sintética de dos fotos gestionadas y Chromium en cada ancho.

## Panel administrativo y carga inicial

El panel usa rutas separadas para Productos, Categorías, Inventario, Contenido web, Campañas, Promociones y Configuración comercial. Los módulos futuros aparecen como texto. La ficha de producto separa identidad, precios, imágenes, características, especificaciones, inventario y publicación. Las especificaciones editables admiten texto, número con unidad y sí/no. Las estructuras JSONB existentes conservan su valor si se dejan intactas. El stock disponible se muestra como lectura y sus ajustes se registran desde Inventario.

El selector de productos consulta páginas de ocho resultados con búsqueda y filtros en el backend. Los IDs seleccionados permanecen al cambiar de página o filtro. La cotización previa de una promoción compara precio base, precio vigente resuelto por PostgreSQL y precio propuesto. La vigencia, la prioridad entre promociones y la elegibilidad de campañas siguen a cargo del resolvedor de 009.

### Rendimiento y seguridad

La línea base del cierre comercial fue 895,23 kB de JavaScript minificado y 275,44 kB gzip en el bloque principal; corresponde a una medición anterior. Las rutas administrativas se cargan bajo demanda; Firebase Authentication permanece en el arranque y Analytics se difiere. El paquete Firebase aún incluye Firestore de manera transitiva aunque no haya código activo que lo importe.

En cinco cargas en frío por versión, Chromium simuló 150 ms de latencia, 200 kB/s de bajada y CPU a 4× de ralentización. Con la misma portada de respaldo y respuestas API controladas, la mediana de JavaScript transferido hasta decodificar la primera imagen pasó de 275,44 a 127,28 kB. El primer pintado de contenido pasó de 2,12 a 1,24 s y la primera imagen decodificada de 2,61 a 1,77 s. Son mediciones locales bajo condiciones controladas.

El override gRPC descrito aquí y los resultados de auditoría son un registro histórico. Vuelve a ejecutar `npm audit` en el lockfile actual antes de decidir si se mantiene. No se retiró el paquete Firebase porque debe validarse la compatibilidad de Auth, Analytics y los módulos de almacenamiento antes de reemplazar el paquete mantenedor.

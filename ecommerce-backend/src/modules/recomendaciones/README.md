# Recomendaciones

El repositorio selecciona identificadores mediante estrategias SQL con parámetros. Cada ruta selecciona las estrategias requeridas en un registro local. La API junta sus identificadores en una sola consulta al repositorio del catálogo, que conserva los precios del resolvedor CMS y el tratamiento de imágenes públicas. Navegar a una ficha dispara una notificación de consulta independiente. PostgreSQL registra la consulta bajo un bloqueo por usuario para evitar duplicados concurrentes.

## API

- `GET /api/v1/recomendaciones/inicio` ofrece populares, más vendidos y una selección de productos publicados recientes.
- `GET /api/v1/recomendaciones/productos/:id` devuelve similares, complementarios y comprados juntos. Una ficha no publicada devuelve 404.
- `POST /api/v1/recomendaciones/carrito` devuelve complementarios de hasta 60 identificadores públicos.
- `POST /api/v1/recomendaciones/recientes` resuelve hasta 12 identificadores guardados en el navegador de un visitante.
- `GET /api/v1/recomendaciones/personales` usa la identidad activa de Firebase y PostgreSQL. Devuelve productos recomendados y vistas recientes solo de la cuenta autenticada.
- `POST /api/v1/recomendaciones/consultas` registra una vista autenticada de un producto público. El cuerpo solo acepta `id`.
- `GET|POST /api/v1/admin/productos/:id/relaciones` y `PATCH /api/v1/admin/productos/:id/relaciones/:relation/desactivar` administran relaciones dirigidas con autorización administrativa. El catálogo de tipos proviene de PostgreSQL. Las selecciones repetidas reactivan la relación histórica y la restricción única impide duplicados. Un producto no puede relacionarse consigo mismo.

Las respuestas de las estrategias contienen hasta cuatro tarjetas por grupo. Precios, disponibilidad y fotos usan la representación pública del catálogo. Las vistas recientes pueden mostrar un artículo que quedó agotado, identificado como tal. Las recomendaciones activas excluyen productos sin stock. El inicio conserva las secciones del CMS y evita volver a listar sus identificadores en los bloques generales.

## Criterios y privacidad

- Similares prioriza alternativas editoriales, categoría, coincidencias de marca, especificaciones y palabras de características. El rango de precio base de afinidad es ±35 %. En las tarjetas se muestra el precio comercial vigente.
- Complementarios usa relaciones activas COMPLEMENTARIO y COMPATIBLE. No inventa compatibilidad.
- Populares ordena por usuarios distintos que consultaron el producto en los últimos 30 días. No cuenta la navegación anónima, que solo se guarda localmente.
- Más vendidos agrega unidades de pedidos con pago aprobado. Comprados juntos exige al menos dos pedidos aprobados diferentes. Ambos excluyen métodos y referencias de simulación. La ausencia de una marca de simulación no es una certificación externa del pago.
- Para ti combina vistas recientes, favoritos y compras aprobadas no simuladas. Se excluyen los productos que originaron las señales. Si no hay señal suficiente, siguen disponibles las recomendaciones generales.
- Las consultas repetidas se limitan a una por producto cada 30 minutos y a 30 registradas por usuario en una hora. El invitado puede limpiar sus 12 identificadores locales. El usuario de aplicación tiene SELECT e INSERT en historial, sin DELETE. El borrado autenticado queda pendiente de una operación de alcance propio aprobada.

No se requieren tablas, migraciones ni permisos nuevos. Se reutilizan los índices de consultas por producto y usuario, pedidos por usuario y detalles por producto. Las pruebas de volumen se ejecutan solo en la base descartable del verificador de Fase 8 con `UNISHOP_RECOMMENDATION_BENCH=true`. El volumen agrega 2 000 productos, 600 usuarios, 8 000 pedidos aprobados sintéticos, 16 000 líneas y 40 000 consultas a la base descartable.

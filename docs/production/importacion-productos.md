# Importación masiva de productos

La pantalla está integrada en **Administración → Productos → Importar Excel o CSV**. Requiere rol `ADMINISTRADOR` confirmado por Firebase Authentication y PostgreSQL. No sustituye el flujo de imágenes: se agregan después desde la galería segura del producto.

## Formato y límites

- `.csv` UTF-8 o `.xlsx` Open XML; `.xls` antiguo no se admite.
- Descarga la plantilla CSV incluida en la pantalla.
- Columnas obligatorias: `sku`, `nombre`, `categoria`, `precio`.
- Opcionales: `marca`, `precioAnterior`, `stock`, `stockMinimo`, `descripcion`, `caracteristicas`, `especificacionesTecnicas` (objeto JSON).
- Hasta 50 filas por lote, 5 MiB de archivo, 20 columnas y 30 KiB de JSON enviado. Excel con fórmulas, vínculos externos, archivos cifrados/ZIP64, hojas ocultas o estructuras XML inseguras se rechaza.
- Los precios se normalizan a dos decimales; `stock` admite entero no negativo, por defecto cero; `stockMinimo` por defecto cinco. Las categorías deben existir. SKU duplicados dentro del lote y contra PostgreSQL se identifican por fila.

## Flujo

1. El navegador analiza el archivo localmente; la vista previa no crea filas.
2. El backend vuelve a validar todo y consulta las categorías/SKU existentes.
3. El administrador confirma con **Importar N válidos**. Errores por fila se omiten, no cancelan las filas válidas.
4. Una transacción vuelve a comprobar duplicados bajo bloqueo, crea los productos en `EN_EDICION` y nunca actualiza un producto existente.
5. El stock inicial positivo se establece mediante el servicio de inventario existente y deja un movimiento `REPOSICION` con el administrador responsable; stock cero reconcilia alertas. Si falla un movimiento, toda la transacción revierte los productos del lote.
6. La respuesta muestra cuántas filas se importaron y cuáles se omitieron por conflicto ocurrido después de la vista previa.

Rutas administrativas: `POST /api/v1/admin/productos/importacion/previsualizar` y `POST /api/v1/admin/productos/importacion`, ambas bajo autorización administrativa existente.

No se importan URLs externas, archivos de imagen ni datos desde páginas web. Las imágenes se cargan posteriormente a Firebase Storage por el flujo backend ya existente. No hay scraping de Falabella.

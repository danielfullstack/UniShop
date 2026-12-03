# Clientes administrativos

La interfaz está en `/admin/clientes`. Las operaciones API requieren un token Firebase verificado y una cuenta activa con rol PostgreSQL ADMINISTRADOR. El directorio muestra el contacto exclusivamente a administradores y sus descargas omiten correo y teléfono. Las respuestas omiten el UID de Firebase y las credenciales.

| Ruta relativa a `/api/v1/admin` | Operación |
| --- | --- |
| `GET /clientes` | Directorio paginado. Admite `q`, `estado`, `desde`, `hasta` y `pagina`. |
| `GET /clientes/:id` | Ficha, métricas históricas y pedidos paginados mediante `pagina`. |
| `PATCH /clientes/:id/estado` | Activa o desactiva con `activo` y `version`. Protege al actor y las cuentas cuyo rol difiere de CLIENTE. |
| `GET /clientes/exportar/:formato` | Directorio filtrado en PDF, Excel o CSV. |
| `GET /clientes/:id/pedidos/exportar/:formato` | Historial y métricas del cliente en los mismos formatos. |

Total, activos e inactivos cuentan todas las cuentas CLIENTE. Nuevos cuenta altas en el periodo de registro en America/Lima, con 30 días de referencia si no se eligen fechas. Las fechas del directorio son inclusivas. Se calculan importes, ticket y compras sobre pagos aprobados, con la simulación separada según método o referencia. Los pedidos impagos y pagos rechazados no contribuyen. Las exportaciones usan los adaptadores existentes y admiten hasta 2000 registros.

Cada solicitud autenticada vuelve a consultar el perfil activo, incluso si el ID token precede a la desactivación. Carrito, favoritos, pedidos, pagos e historial de consultas toman un bloqueo compartido sobre la cuenta dentro de la transacción. Una desactivación y una escritura concurrente quedan ordenadas por ese bloqueo. Se conservan Firebase Authentication, los pedidos, los pagos y las demás relaciones. El runtime ya tiene SELECT y UPDATE restringido a estado para esta operación. No tiene permiso para cambiar id_rol ni eliminar usuarios.

## Revisión de módulos

- **Gestión de usuarios** incorpora ahora la gestión del estado de clientes y su ficha comercial. El registro, la sincronización y la edición del perfil propio existían. Falta una gestión general de cuentas internas y un procedimiento administrado para cambios de identidad.
- **Notificaciones** tiene persistencia y generación de eventos asociados a pedidos. El detalle de pedido muestra esas notificaciones y el inventario registra sus alertas por separado. Falta un centro administrativo para buscar, supervisar y gestionar entregas.
- **Configuración comercial** está implementada para el CMS. Gestiona secciones, identidad, logotipo, contacto y pie con publicación. Falta una consola general autorizada para tarifas reales, medios de pago y ajustes operativos. El checkout simulado sigue configurado en el backend.
- **Roles y permisos** existe como catálogo PostgreSQL y mecanismo de autorización. Falta una interfaz de administración. El runtime carece del permiso de asignación.

## Propuesta para limpiar el historial autenticado

Añadir `DELETE /recomendaciones/consultas/me`, con identidad derivada del token Firebase y sin aceptar un ID de cliente externo. Un componente de autenticación separado del runtime ordinario emitiría una autorización firmada de vida corta, ligada al UID, audiencia, acción y fecha de corte. Una función SECURITY DEFINER comprobaría la firma y la vigencia, resolvería el UID a su cliente activo y eliminaría exclusivamente sus consultas anteriores al corte. Repetir la autorización conservaría las vistas posteriores al corte.

Usar un propietario NOLOGIN con SELECT acotado a la identidad y DELETE solo en historial_consultas, objetos calificados, search_path seguro y EXECUTE revocado a PUBLIC. La aplicación recibiría solo EXECUTE de la operación dedicada. El emisor debe estar separado del rol invocador para que un runtime comprometido no pueda fabricar otra identidad. Una variable de sesión controlada por ese mismo rol por sí sola no establece identidad. La operación requiere aprobación y pruebas de falsificación, caducidad, concurrencia y aislamiento antes de instalarse.

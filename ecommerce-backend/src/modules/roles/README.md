# Roles y permisos

`/admin/roles-permisos` es una pantalla de solo lectura para `CLIENTE` (1) y `ADMINISTRADOR` (2). Muestra la matriz general de capacidades; no crea roles, no asigna permisos y no promueve usuarios.

Firebase Authentication verifica la identidad. PostgreSQL confirma el rol y estado vigente de la cuenta en cada solicitud. El backend reserva todos los endpoints `/admin/*` para usuarios activos con rol `ADMINISTRADOR`. Los clientes mantienen acceso a sus propias operaciones comerciales y no pueden consultar ni modificar recursos administrativos.

Las cuentas administrativas no se gestionan desde esta pantalla. La cuenta principal se conserva como único administrador activo; la aplicación no ofrece acciones de promoción ni desactivación administrativa.

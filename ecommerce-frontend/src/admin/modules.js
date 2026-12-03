export const adminGroups = [
  ["Administración", [["notificaciones","Notificaciones","bell"],["roles-permisos","Roles y permisos","shield"]]],
  ["Análisis", [["dashboard", "Dashboard", "monitor"], ["informes", "Informes", "menu"]]],
  ["Catálogo", [
    ["productos", "Productos", "box"],
    ["categorias", "Categorías", "tag"],
    ["inventario", "Inventario", "disk"],
  ]],
  ["Ventas", [["pedidos", "Pedidos", "cart"], ["pagos", "Pagos", "tag"], ["clientes", "Clientes", "user"]]],
  ["Comercial", [
    ["contenido-web", "Contenido web", "monitor"],
    ["contenido-web/campanas", "Campañas", "bolt"],
    ["contenido-web/promociones", "Promociones", "tag"],
    ["cupones", "Cupones", "tag"],
    ["contenido-web/configuracion", "Configuración comercial", "menu"],
  ]],
];

export const can = (role) => role === "ADMINISTRADOR";

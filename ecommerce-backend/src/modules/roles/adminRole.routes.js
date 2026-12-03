import { Router } from 'express';
const matrix=[
    {nombre:'Catálogo público',cliente:'Sí',administrador:'Sí'},
    {nombre:'Perfil, carrito, favoritos y pedidos propios',cliente:'Sí',administrador:'Sí'},
    {nombre:'Productos, categorías, inventario e imágenes',cliente:'Sin acceso',administrador:'Acceso completo'},
    {nombre:'Pedidos y pagos simulados',cliente:'Solo los propios',administrador:'Acceso completo'},
    {nombre:'Dashboard e informes',cliente:'Sin acceso',administrador:'Acceso completo'},
    {nombre:'Cupones, campañas, promociones y CMS',cliente:'Sin acceso',administrador:'Acceso completo'},
    {nombre:'Clientes y notificaciones administrativas',cliente:'Sin acceso',administrador:'Acceso completo'},
    {nombre:'Recomendaciones',cliente:'Solo contenido público',administrador:'Gestión administrativa'},
    {nombre:'Roles existentes y capacidades',cliente:'Sin acceso',administrador:'Solo consulta'},
];

export function adminRoleRoutes(database) {
    const router=Router();
    router.get('/',async (_req,res)=>{
        const {rows}=await database.query('SELECT id_rol AS id,nombre,descripcion FROM public.roles WHERE id_rol IN (1,2) ORDER BY id_rol');
        res.json({data:{roles:rows,matrix}});
    });
    return router;
}

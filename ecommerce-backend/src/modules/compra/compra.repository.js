import { assetPath, parseImageReference } from '../imagenes/image.reference.js';
import { marker as orderMetadataPrefix } from '../pedidos/order-policy.js';
import { imageUrl } from '../catalogo/catalogo.adapter.js';

function image(row) {
    const ref = parseImageReference(row.imagen_url);
    return ref ? ref.productId === row.id ? assetPath(row.id,row.imagen_id) : null : imageUrl(row.imagen_url);
}

export function createPurchaseRepository(db, commercialEnabled) {
    const one = async (sql, params) => (await db.query(sql,params)).rows[0];

    return {
        async quote(lines) {
            if (!lines.length) return [];
            const { rows }=await db.query(`
                WITH entrada AS MATERIALIZED (
                    SELECT * FROM jsonb_to_recordset($1) AS x(id integer,cantidad integer)
                ), oferta AS MATERIALIZED (
                    SELECT e.id,e.cantidad solicitado,p.nombre,p.marca,p.sku,p.stock,
                        p.precio AS base,
                        ${commercialEnabled ? 'COALESCE(pr.precio_efectivo,p.precio)' : 'p.precio'} AS precio,
                        ${commercialEnabled ? 'pr.promocion_id IS NOT NULL' : 'false'} AS promocion,
                        LEAST(e.cantidad,COALESCE(p.stock,0),99) cantidad,
                        i.id_imagen imagen_id,i.url imagen_url
                    FROM entrada e
                    LEFT JOIN (public.productos p JOIN public.estados_producto s
                         ON s.id_estado_producto=p.id_estado_producto AND s.nombre='ACTIVO') ON p.id_producto=e.id
                    ${commercialEnabled ? 'LEFT JOIN cms.web_precios(ARRAY(SELECT id FROM entrada)) pr ON pr.producto_id=p.id_producto' : ''}
                    LEFT JOIN LATERAL (SELECT id_imagen,url FROM public.imagenes_producto
                        WHERE id_producto=p.id_producto ORDER BY orden LIMIT 1) i ON true
                )
                SELECT *, (precio*cantidad)::text subtotal, ((base-precio)*cantidad)::text ahorro
                FROM oferta ORDER BY id`,[JSON.stringify(lines)]);
            return rows.map((row) => ({
                id:row.id, solicitada:row.solicitado, cantidad:row.cantidad,
                producto:row.nombre === null ? null : {
                    id:row.id,nombre:row.nombre,marca:row.marca,sku:row.sku,imagen:image(row),stock:row.stock,
                },
                motivo:row.nombre === null ? 'NO_PUBLICADO'
                    : row.stock === 0 ? 'AGOTADO' : row.cantidad < row.solicitado ? 'CANTIDAD_LIMITADA' : null,
                precioBase:row.base,precio:row.precio,promocion:row.promocion,
                subtotal:row.subtotal ?? '0.00',ahorro:row.ahorro ?? '0.00',
            }));
        },
        async lockCart(user) {
            const created=await one('INSERT INTO public.carrito(id_usuario) VALUES($1) ON CONFLICT(id_usuario) DO NOTHING RETURNING id_carrito',[user]);
            const locked=await one('SELECT id_carrito,xmin::text version FROM public.carrito WHERE id_usuario=$1 FOR UPDATE',[user]);
            return {...locked,version:created ? '0' : locked.version};
        },
        async readCart(user) {
            return await one(`SELECT c.id_carrito,c.xmin::text version,
                COALESCE(jsonb_agg(jsonb_build_object('id',d.id_producto,'cantidad',d.cantidad)
                    ORDER BY d.id_producto) FILTER(WHERE d.id_producto IS NOT NULL),'[]') AS items
                FROM public.carrito c LEFT JOIN public.carrito_detalle d USING(id_carrito)
                WHERE c.id_usuario=$1 GROUP BY c.id_carrito,c.xmin::text`,[user]) ?? { version:'0',items:[] };
        },
        lockProducts: (ids) => db.query(`SELECT id_producto FROM public.productos
            WHERE id_producto=ANY($1::int[]) ORDER BY id_producto FOR SHARE`,[ids]),
        async putItems(cart, lines) {
            if (!lines.length) return;
            await db.query(`INSERT INTO public.carrito_detalle(id_carrito,id_producto,cantidad)
                SELECT $1,id,cantidad FROM jsonb_to_recordset($2) AS x(id integer,cantidad integer)
                ON CONFLICT(id_carrito,id_producto) DO UPDATE SET cantidad=EXCLUDED.cantidad
                WHERE carrito_detalle.cantidad IS DISTINCT FROM EXCLUDED.cantidad`,[cart,JSON.stringify(lines)]);
        },
        removeItem: (cart,id) => db.query('DELETE FROM public.carrito_detalle WHERE id_carrito=$1 AND id_producto=$2',[cart,id]),
        removeItems: (cart,ids) => db.query('DELETE FROM public.carrito_detalle WHERE id_carrito=$1 AND id_producto=ANY($2::int[])',[cart,ids]),
        clear: (cart) => db.query('DELETE FROM public.carrito_detalle WHERE id_carrito=$1',[cart]),
        async clampPendingOrders(user, lines) {
            if (!lines.length) return;
            await db.query(`UPDATE public.pedidos p SET observaciones=$3 ||
                jsonb_set(substring(p.observaciones FROM length($3::text)+1)::jsonb,'{carrito}',(
                    SELECT COALESCE(jsonb_object_agg(q.key,LEAST(q.value::int,COALESCE(x.cantidad,q.value::int))),'{}')
                    FROM jsonb_each_text(substring(p.observaciones FROM length($3::text)+1)::jsonb->'carrito') q
                    LEFT JOIN jsonb_to_recordset($2) AS x(id int,cantidad int) ON x.id::text=q.key
                ))::text
                WHERE p.id_usuario=$1 AND p.id_estado_pedido=(SELECT id_estado_pedido FROM public.estados_pedido WHERE nombre='PENDIENTE')
                AND left(p.observaciones,length($3::text))=$3
                AND EXISTS (SELECT 1 FROM jsonb_to_recordset($2) AS e(id int,cantidad int)
                    WHERE CASE WHEN left(p.observaciones,length($3::text))=$3
                    THEN (substring(p.observaciones FROM length($3::text)+1)::jsonb->'carrito'->>e.id::text)::int>e.cantidad END)`,
                [user,JSON.stringify(lines),orderMetadataPrefix]);
        },
        verifySync: () => db.query('SELECT sincronizaciones FROM public.carrito WHERE false'),
        async receiptLedger(cart) {
            return (await one('SELECT sincronizaciones FROM public.carrito WHERE id_carrito=$1',[cart])).sincronizaciones;
        },
        saveReceipt: (cart,key,receipt) => db.query(
            'UPDATE public.carrito SET sincronizaciones=jsonb_set(sincronizaciones,ARRAY[$2::text],$3::jsonb) WHERE id_carrito=$1',
            [cart,key,JSON.stringify(receipt)]),
        async favoriteIds(user) {
            const {rows}=await db.query(`SELECT id_producto FROM public.favoritos
                WHERE id_usuario=$1 ORDER BY fecha_agregado DESC,id_favorito DESC`,[user]);
            return rows.map((row)=>row.id_producto);
        },
        lockFavorites: (user) => db.query('SELECT pg_advisory_xact_lock(50732,$1)',[user]),
        putFavorites: (user,ids) => db.query(`INSERT INTO public.favoritos(id_usuario,id_producto)
            SELECT $1,id FROM unnest($2::int[]) AS q(id)
            ON CONFLICT(id_usuario,id_producto) DO NOTHING`,[user,ids]),
        removeFavorite: (user,id) => db.query('DELETE FROM public.favoritos WHERE id_usuario=$1 AND id_producto=$2',[user,id]),
    };
}

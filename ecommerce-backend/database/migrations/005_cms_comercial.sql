-- Requiere una transacción común y -v cms_target con el nombre literal de la base.
SELECT pg_catalog.set_config('unishop.cms_install_target', :'cms_target', true);
DO $guard$
BEGIN
    IF current_database() = 'unishop' OR current_database() IS DISTINCT FROM
          current_setting('unishop.cms_install_target',true)
       OR current_setting('server_version_num')::int NOT BETWEEN 160000 AND 169999 THEN
        RAISE EXCEPTION 'Destino o versión PostgreSQL no autorizados para CMS';
    END IF;
    IF (SELECT count(*) FROM pg_tables WHERE schemaname='cms')<>9 THEN
        RAISE EXCEPTION 'Ejecute primero 004 en esta transacción';
    END IF;
END
$guard$;

CREATE TABLE cms.cms_campanas (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre varchar(120) NOT NULL CHECK (btrim(nombre)<>''),
    descripcion varchar(500),
    inicio timestamptz NOT NULL,
    fin timestamptz NOT NULL,
    estado text NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','HABILITADA','DESACTIVADA','ARCHIVADA')),
    version bigint NOT NULL DEFAULT 1 CHECK (version>0),
    creado_por int NOT NULL REFERENCES public.usuarios,
    actualizado_por int NOT NULL REFERENCES public.usuarios,
    creado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    actualizado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    CHECK (isfinite(inicio) AND isfinite(fin) AND fin>inicio)
);
CREATE INDEX cms_campanas_ventana_idx ON cms.cms_campanas(inicio,fin) WHERE estado='HABILITADA';
ALTER TABLE cms.cms_banners ADD FOREIGN KEY (campana_id) REFERENCES cms.cms_campanas;

CREATE TABLE cms.cms_campana_productos (
    campana_id bigint REFERENCES cms.cms_campanas,
    producto_id int REFERENCES public.productos,
    orden smallint NOT NULL CHECK (orden>0),
    PRIMARY KEY (campana_id,producto_id),
    UNIQUE (campana_id,orden) DEFERRABLE
);
CREATE INDEX cms_campana_producto_idx ON cms.cms_campana_productos(producto_id,campana_id);

CREATE TABLE cms.cms_promociones (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    campana_id bigint REFERENCES cms.cms_campanas,
    nombre varchar(120) NOT NULL CHECK (btrim(nombre)<>''),
    tipo text NOT NULL CHECK (tipo IN ('PORCENTAJE','PRECIO_FIJO')),
    porcentaje numeric(5,2),
    precio_fijo numeric(10,2),
    prioridad smallint NOT NULL DEFAULT 0 CHECK (prioridad BETWEEN 0 AND 100),
    inicio timestamptz NOT NULL,
    fin timestamptz NOT NULL,
    estado text NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','HABILITADA','DESACTIVADA','ARCHIVADA')),
    version bigint NOT NULL DEFAULT 1 CHECK (version>0),
    creado_por int NOT NULL REFERENCES public.usuarios,
    actualizado_por int NOT NULL REFERENCES public.usuarios,
    creado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    actualizado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    CHECK (isfinite(inicio) AND isfinite(fin) AND fin>inicio),
    CHECK ((tipo='PORCENTAJE' AND porcentaje IS NOT NULL AND porcentaje>0 AND porcentaje<100 AND precio_fijo IS NULL)
        OR (tipo='PRECIO_FIJO' AND precio_fijo IS NOT NULL AND precio_fijo>0 AND precio_fijo<>'NaN'::numeric AND porcentaje IS NULL))
);
CREATE INDEX cms_promociones_ventana_idx ON cms.cms_promociones(inicio,fin) WHERE estado='HABILITADA';
CREATE INDEX cms_promociones_campana_idx ON cms.cms_promociones(campana_id);

CREATE TABLE cms.cms_promocion_productos (
    promocion_id bigint REFERENCES cms.cms_promociones,
    producto_id int REFERENCES public.productos,
    PRIMARY KEY (promocion_id,producto_id)
);
CREATE INDEX cms_promocion_producto_idx ON cms.cms_promocion_productos(producto_id,promocion_id);

CREATE TABLE cms.cms_eventos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id int NOT NULL REFERENCES public.usuarios,
    accion text NOT NULL CHECK (accion IN ('CREAR_BORRADOR','COPIAR_REVISION','GUARDAR_BORRADOR','PUBLICAR',
        'EDITAR_CAMPANA','EDITAR_PROMOCION','GESTIONAR_RECURSO')),
    fecha timestamptz NOT NULL DEFAULT statement_timestamp(),
    peticion_id uuid NOT NULL,
    revision_id bigint REFERENCES cms.cms_revisiones,
    campana_id bigint REFERENCES cms.cms_campanas,
    promocion_id bigint REFERENCES cms.cms_promociones,
    recurso_id bigint REFERENCES cms.cms_recursos,
    version_previa bigint CHECK (version_previa>0),
    version_nueva bigint CHECK (version_nueva>0),
    CHECK (num_nonnulls(revision_id,campana_id,promocion_id,recurso_id)=1)
);
CREATE INDEX cms_eventos_revision_idx ON cms.cms_eventos(revision_id,fecha DESC);
CREATE INDEX cms_eventos_campana_idx ON cms.cms_eventos(campana_id,fecha DESC);
CREATE INDEX cms_eventos_promocion_idx ON cms.cms_eventos(promocion_id,fecha DESC);
CREATE INDEX cms_eventos_recurso_idx ON cms.cms_eventos(recurso_id,fecha DESC);

-- Resolvedor interno en una pasada por lote. NULL selecciona el catálogo activo completo para proyecciones.
CREATE FUNCTION cms.resolver_precios(ids int[], instante timestamptz)
RETURNS TABLE (producto_id int, precio_base numeric, precio_efectivo numeric, promocion_id bigint)
LANGUAGE sql STABLE
AS $sql$
    WITH productos AS MATERIALIZED (
        SELECT p.id_producto,p.precio FROM public.productos p JOIN public.estados_producto e USING(id_estado_producto)
        WHERE e.nombre='ACTIVO' AND p.precio>0 AND p.precio<'Infinity'::numeric AND (ids IS NULL OR p.id_producto=ANY(ids))
    ), candidatos AS (
        SELECT p.id_producto,m.id,m.prioridad,p.precio,
            CASE m.tipo WHEN 'PORCENTAJE' THEN round(p.precio*(100-m.porcentaje)/100,2)
                        ELSE m.precio_fijo END efectivo
        FROM productos p JOIN cms.cms_promocion_productos pp ON pp.producto_id=p.id_producto
        JOIN cms.cms_promociones m ON m.id=pp.promocion_id AND m.estado='HABILITADA'
            AND m.inicio<=instante AND instante<m.fin
        LEFT JOIN cms.cms_campanas c ON c.id=m.campana_id
        WHERE m.campana_id IS NULL OR (c.estado='HABILITADA' AND c.inicio<=instante AND instante<c.fin
            AND EXISTS (SELECT 1 FROM cms.cms_campana_productos cp WHERE cp.campana_id=c.id AND cp.producto_id=p.id_producto))
    ), elegidos AS (
        SELECT DISTINCT ON (id_producto) id_producto,id,efectivo FROM candidatos
        WHERE efectivo>=0.01 AND efectivo<precio
        ORDER BY id_producto,efectivo,prioridad DESC,id
    )
    SELECT p.id_producto,p.precio,coalesce(e.efectivo,p.precio),e.id
    FROM productos p LEFT JOIN elegidos e USING(id_producto);
$sql$;

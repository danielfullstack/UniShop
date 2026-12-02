-- Requiere una transacción común y -v cms_target con el nombre literal de la base.
SELECT pg_catalog.set_config('unishop.cms_install_target', :'cms_target', true);
DO $guard$
BEGIN
    IF current_database() = 'unishop' OR current_database() IS DISTINCT FROM
          current_setting('unishop.cms_install_target',true)
       OR current_setting('server_version_num')::int NOT BETWEEN 160000 AND 169999 THEN
        RAISE EXCEPTION 'Destino o versión PostgreSQL no autorizados para CMS';
    END IF;
    IF to_regnamespace('cms') IS NOT NULL OR (SELECT count(*) FROM pg_tables WHERE schemaname='public')<>25 THEN
        RAISE EXCEPTION 'El CMS exige 25 tablas public y un esquema cms ausente';
    END IF;
END
$guard$;

CREATE SCHEMA cms;
REVOKE ALL ON SCHEMA cms FROM PUBLIC;

CREATE TABLE cms.cms_recursos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    proposito text NOT NULL CHECK (proposito IN ('BANNER','CAMPANA','LOGO')),
    estado text NOT NULL DEFAULT 'RESERVADO' CHECK (estado IN ('RESERVADO','LISTO','RETIRO_PENDIENTE','RETIRADO')),
    clave_operacion uuid NOT NULL UNIQUE,
    bucket varchar(223) NOT NULL CHECK (bucket ~ '^[a-z0-9][a-z0-9.-]+[a-z0-9]$'),
    objeto varchar(300) NOT NULL,
    generacion numeric(20,0) CHECK (generacion > 0 AND generacion < 'Infinity'::numeric),
    mime text CHECK (mime IN ('image/jpeg','image/png','image/webp')),
    bytes integer CHECK (bytes BETWEEN 1 AND 5242880),
    ancho smallint CHECK (ancho BETWEEN 1 AND 4096),
    alto smallint CHECK (alto BETWEEN 1 AND 4096),
    hash_entrada text NOT NULL CHECK (hash_entrada ~ '^[a-f0-9]{64}$'),
    hash_contenido text CHECK (hash_contenido ~ '^[a-f0-9]{64}$'),
    version_atestacion smallint CHECK (version_atestacion > 0),
    creado_por int NOT NULL REFERENCES public.usuarios,
    creado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    actualizado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    UNIQUE (bucket,objeto),
    CHECK (objeto = CASE proposito WHEN 'BANNER' THEN 'cms/banners/' WHEN 'CAMPANA' THEN 'cms/campanas/'
                  ELSE 'cms/logos/' END || clave_operacion::text),
    CHECK (estado <> 'LISTO' OR num_nonnulls(generacion,mime,bytes,ancho,alto,hash_contenido,version_atestacion)=7),
    CHECK (proposito <> 'LOGO' OR (bytes <= 1048576 AND ancho <= 1024 AND alto <= 1024))
);

CREATE TABLE cms.cms_portadas (
    id smallint PRIMARY KEY CHECK (id=1),
    revision_publica_id bigint,
    version bigint NOT NULL DEFAULT 1 CHECK (version>0),
    actualizado_en timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE cms.cms_revisiones (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    portada_id smallint NOT NULL DEFAULT 1 REFERENCES cms.cms_portadas,
    base_publica_id bigint,
    origen_id bigint,
    estado text NOT NULL DEFAULT 'BORRADOR' CHECK (estado IN ('BORRADOR','SELLADA')),
    version bigint NOT NULL DEFAULT 1 CHECK (version>0),
    nombre_tienda varchar(100) NOT NULL CHECK (btrim(nombre_tienda)<>''),
    logo_id bigint REFERENCES cms.cms_recursos,
    texto_footer varchar(500),
    email_contacto varchar(254),
    telefono_contacto varchar(24),
    creado_por int NOT NULL REFERENCES public.usuarios,
    sellado_por int REFERENCES public.usuarios,
    creado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    actualizado_en timestamptz NOT NULL DEFAULT statement_timestamp(),
    sellado_en timestamptz,
    UNIQUE (portada_id,id),
    FOREIGN KEY (portada_id,base_publica_id) REFERENCES cms.cms_revisiones(portada_id,id),
    FOREIGN KEY (portada_id,origen_id) REFERENCES cms.cms_revisiones(portada_id,id),
    CHECK (id IS DISTINCT FROM base_publica_id AND id IS DISTINCT FROM origen_id),
    CHECK ((estado='SELLADA' AND sellado_en IS NOT NULL AND sellado_por IS NOT NULL)
        OR (estado='BORRADOR' AND sellado_en IS NULL AND sellado_por IS NULL))
);

ALTER TABLE cms.cms_portadas ADD FOREIGN KEY (id,revision_publica_id) REFERENCES cms.cms_revisiones(portada_id,id);
CREATE INDEX cms_revisiones_base_idx ON cms.cms_revisiones(base_publica_id);
CREATE INDEX cms_revisiones_origen_idx ON cms.cms_revisiones(origen_id);
CREATE INDEX cms_revisiones_logo_idx ON cms.cms_revisiones(logo_id);
CREATE INDEX cms_revisiones_fecha_idx ON cms.cms_revisiones(portada_id,creado_en DESC,id DESC);

CREATE TABLE cms.cms_secciones (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    revision_id bigint NOT NULL REFERENCES cms.cms_revisiones,
    tipo text NOT NULL CHECK (tipo IN ('CARRUSEL','BANNERS_SECUNDARIOS','BANNER_INTERMEDIO',
        'CATEGORIAS','OFERTAS','DESTACADOS','MARCAS','NUEVOS','RECOMENDACIONES')),
    titulo varchar(120),
    orden smallint NOT NULL CHECK (orden>0),
    visible boolean NOT NULL DEFAULT true,
    limite smallint NOT NULL CHECK (limite BETWEEN 1 AND CASE tipo
        WHEN 'CARRUSEL' THEN 5 WHEN 'BANNERS_SECUNDARIOS' THEN 3 WHEN 'BANNER_INTERMEDIO' THEN 1
        WHEN 'CATEGORIAS' THEN 8 WHEN 'MARCAS' THEN 6 ELSE 12 END),
    UNIQUE (revision_id,tipo),
    UNIQUE (revision_id,orden) DEFERRABLE,
    CHECK (tipo <> 'RECOMENDACIONES' OR NOT visible)
);

CREATE TABLE cms.cms_banners (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    seccion_id bigint NOT NULL REFERENCES cms.cms_secciones,
    campana_id bigint,
    recurso_escritorio_id bigint NOT NULL REFERENCES cms.cms_recursos,
    recurso_movil_id bigint NOT NULL REFERENCES cms.cms_recursos,
    titulo varchar(120) NOT NULL CHECK (btrim(titulo)<>''),
    subtitulo varchar(250),
    rotulo varchar(45),
    alt_escritorio varchar(180) NOT NULL CHECK (btrim(alt_escritorio)<>''),
    alt_movil varchar(180) NOT NULL CHECK (btrim(alt_movil)<>''),
    texto_boton varchar(45),
    destino varchar(512),
    orden smallint NOT NULL CHECK (orden>0),
    habilitado boolean NOT NULL DEFAULT true,
    inicio timestamptz,
    fin timestamptz,
    UNIQUE (seccion_id,orden) DEFERRABLE,
    CHECK ((inicio IS NULL AND fin IS NULL) OR (num_nonnulls(inicio,fin)=2 AND isfinite(inicio) AND isfinite(fin) AND fin>inicio)),
    CHECK ((texto_boton IS NULL AND destino IS NULL) OR
           (num_nonnulls(texto_boton,destino)=2 AND btrim(texto_boton)<>''
            AND destino ~ '^/catalogo(/[1-9][0-9]{0,9})?$'))
);
CREATE INDEX cms_banners_escritorio_idx ON cms.cms_banners(recurso_escritorio_id);
CREATE INDEX cms_banners_movil_idx ON cms.cms_banners(recurso_movil_id);
CREATE INDEX cms_banners_campana_idx ON cms.cms_banners(campana_id);

CREATE TABLE cms.cms_seccion_productos (
    seccion_id bigint REFERENCES cms.cms_secciones,
    producto_id int REFERENCES public.productos,
    orden smallint NOT NULL CHECK (orden>0),
    PRIMARY KEY (seccion_id,producto_id),
    UNIQUE (seccion_id,orden) DEFERRABLE
);
CREATE INDEX cms_seccion_producto_idx ON cms.cms_seccion_productos(producto_id);

CREATE TABLE cms.cms_seccion_categorias (
    seccion_id bigint REFERENCES cms.cms_secciones,
    categoria_id int REFERENCES public.categorias,
    orden smallint NOT NULL CHECK (orden>0),
    PRIMARY KEY (seccion_id,categoria_id),
    UNIQUE (seccion_id,orden) DEFERRABLE
);
CREATE INDEX cms_seccion_categoria_idx ON cms.cms_seccion_categorias(categoria_id);

CREATE TABLE cms.cms_seccion_marcas (
    seccion_id bigint REFERENCES cms.cms_secciones,
    marca_clave varchar(100) NOT NULL CHECK (marca_clave<>'' AND marca_clave=lower(btrim(marca_clave))),
    orden smallint NOT NULL CHECK (orden>0),
    PRIMARY KEY (seccion_id,marca_clave),
    UNIQUE (seccion_id,orden) DEFERRABLE
);

CREATE TABLE cms.cms_enlaces_footer (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    revision_id bigint NOT NULL REFERENCES cms.cms_revisiones,
    tipo text NOT NULL CHECK (tipo IN ('AYUDA','POLITICA','RED','BENEFICIO')),
    etiqueta varchar(100) NOT NULL CHECK (btrim(etiqueta)<>''),
    descripcion varchar(250),
    destino varchar(512),
    orden smallint NOT NULL CHECK (orden>0),
    UNIQUE (revision_id,tipo,orden) DEFERRABLE,
    CHECK ((tipo='BENEFICIO' AND destino IS NULL) OR
        (destino IS NOT NULL AND
         ((tipo='RED' AND destino ~ '^https://(www[.])?(instagram[.]com|facebook[.]com|linkedin[.]com|youtube[.]com|tiktok[.]com)/[A-Za-z0-9_@/.-]+$')
         OR (tipo IN ('AYUDA','POLITICA','BENEFICIO') AND destino IN ('/catalogo','/perfil','/recuperar-contrasena')))))
);

INSERT INTO cms.cms_portadas(id) VALUES (1);

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import EditorialBanner from "../store/EditorialBanner.jsx";
import StoreCarousel from "../store/StoreCarousel.jsx";
import { adminErrorMessage } from "../services/api/admin.js";
import { useAdminQuery } from "./useAdminQuery.js";
import { bannerForm, bannerStatus, blocks, limaInput, moveBanner } from "./cmsEditor.js";
import AdminCmsCommercial from "./AdminCmsCommercial.jsx";
import "./AdminCms.css";

function usePrivateImage(id, api, onAccessError) {
  const load = useCallback((signal) => id ? api.cmsImage(id, signal) : Promise.resolve(null), [api, id]);
  const { data, error, loading } = useAdminQuery(load, onAccessError);
  const [image, setImage] = useState(null);
  useEffect(() => {
    if (!data) return undefined;
    const url = URL.createObjectURL(data);
    setImage({ data, url });
    return () => URL.revokeObjectURL(url);
  }, [data]);
  return { url: image?.data === data ? image?.url : null, error, loading };
}

function Thumbnail({ item, api, onAccessError }) {
  const photo = usePrivateImage(item.escritorio, api, onAccessError);
  return photo.url ? <img src={photo.url} alt={item.altEscritorio} /> :
    <span>{photo.error ? "Vista no disponible" : "Cargando imagen…"}</span>;
}

function Preview({ item, api, onAccessError }) {
  const [mobile, setMobile] = useState(false);
  const photo = usePrivateImage(mobile ? item.movil : item.escritorio, api, onAccessError);
  const slide = { id: item.id, order: 1, kicker: item.rotulo, title: item.titulo, subtitle: item.subtitulo,
    action: item.boton, target: item.destino ?? "/catalogo",
    image: { desktop: photo.url, alt: mobile ? item.altMovil : item.altEscritorio } };
  return <section aria-label="Vista previa privada" className="cms-preview">
    <h2>Vista previa privada</h2>
    <div className="manage-actions">
      <button type="button" aria-pressed={!mobile} onClick={() => setMobile(false)}>Escritorio</button>
      <button type="button" aria-pressed={mobile} onClick={() => setMobile(true)}>Móvil</button>
    </div>
    {photo.error ? <p role="alert">No se pudo cargar la imagen.</p> : photo.url ?
      <div className={`store-home cms-preview-frame${mobile ? " cms-preview-mobile" : ""}`} inert>
        {item.tipo === "CARRUSEL" ? <StoreCarousel slides={[slide]} autoplay={false} /> :
          <EditorialBanner banner={slide} className="store-wide-banner" />}
      </div> : <p role="status">Cargando vista previa…</p>}
  </section>;
}

function MediaSelector({ variant, label, initial, api, resources, refresh, onAccessError, disabled }) {
  const [id, setId] = useState(initial ?? "");
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = resources.filter((item) => item.estado === "LISTO");
  async function upload() {
    if (!pending || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api.cmsUpload(pending.file, pending.key);
      setId(result.id);
      setPending(null);
      refresh();
    } catch (failure) {
      onAccessError(failure);
      setError(adminErrorMessage(failure));
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return <fieldset className="cms-media-field" disabled={disabled || busy}>
    <legend>{label}</legend>
    <label>Recurso existente de {label.toLowerCase()}
      <select name={variant} required value={id} onChange={(event) => setId(event.target.value)}>
        <option value="">Seleccionar recurso</option>
        {id && !ready.some((item) => item.id === id) && <option value={id}>Recurso {id}</option>}
        {ready.map((item) => <option value={item.id} key={item.id}>Recurso {item.id} · {item.ancho} × {item.alto}</option>)}
      </select>
    </label>
    <label>Archivo de {label.toLowerCase()}
      <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
        const file = event.target.files?.[0];
        setPending(file ? { file, key: crypto.randomUUID() } : null);
      }} />
    </label>
    {pending && <button type="button" onClick={upload}>{busy ? "Cargando…" : `Cargar imagen de ${label.toLowerCase()}`}</button>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}

function BannerForm({ item, type, api, resources, busy, refresh, onAccessError, onSave, onClose }) {
  return <form className="manage-editor cms-form" onSubmit={(event) => {
    event.preventDefault();
    onSave(item?.id, bannerForm(event.currentTarget, type));
  }}>
    <h2>{item ? "Editar banner" : "Nuevo banner"}</h2>
    <p>JPEG, PNG o WebP estáticos de hasta 5 MiB. Para el carrusel, recomendamos 1440 × 600 px en escritorio y 768 × 800 px en móvil.</p>
    <fieldset className="manage-fields" disabled={busy}>
      <label>Título<input name="titulo" required maxLength={120} defaultValue={item?.titulo} /></label>
      <label>Rótulo<input name="rotulo" maxLength={45} defaultValue={item?.rotulo} /></label>
      <label className="manage-wide">Subtítulo<textarea name="subtitulo" maxLength={250} defaultValue={item?.subtitulo} /></label>
      <MediaSelector label="Escritorio" variant="escritorio" initial={item?.escritorio}
        api={api} resources={resources} refresh={refresh} onAccessError={onAccessError} disabled={busy} />
      <MediaSelector label="Móvil" variant="movil" initial={item?.movil}
        api={api} resources={resources} refresh={refresh} onAccessError={onAccessError} disabled={busy} />
      <label>Texto alternativo de escritorio<input name="altEscritorio" required maxLength={180} defaultValue={item?.altEscritorio} /></label>
      <label>Texto alternativo móvil<input name="altMovil" required maxLength={180} defaultValue={item?.altMovil} /></label>
      <label>Texto del botón<input name="boton" maxLength={45} defaultValue={item?.boton} /></label>
      <label>Destino interno<input name="destino" placeholder="/catalogo" pattern="/catalogo(/[1-9][0-9]{0,9})?"
        defaultValue={item?.destino} /></label>
      <label>Inicio en Lima<input type="datetime-local" name="inicio" defaultValue={limaInput(item?.inicio)} /></label>
      <label>Fin en Lima<input type="datetime-local" name="fin" defaultValue={limaInput(item?.fin)} /></label>
      <label className="cms-check"><input type="checkbox" name="habilitado" defaultChecked={item?.habilitado ?? true} /> Activo en el borrador</label>
    </fieldset>
    <div className="manage-actions">
      <button className="manage-primary" type="submit" disabled={busy}>Guardar banner</button>
      <button type="button" onClick={onClose} disabled={busy}>Cancelar</button>
    </div>
  </form>;
}

export default function AdminCms() {
  const { api, onAccessError } = useOutletContext();
  const panel = useParams()["*"]?.replace(/\/$/,"") || "";
  const trade = panel === "campanas" || panel === "promociones";
  const configuration = panel === "configuracion";
  const drafts = useAdminQuery(api.cmsDrafts, onAccessError);
  const [draft, setDraft] = useState(null);
  const [type, setType] = useState("CARRUSEL");
  const [editor, setEditor] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const requestInFlight = useRef(false);
  const [conflict, setConflict] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const commercial = useAdminQuery(api.cmsCommercial, onAccessError);
  const publication = useAdminQuery(api.cmsPublication, onAccessError);
  const [status, setStatus] = useState(null);
  const resources = useAdminQuery(api.cmsResources, onAccessError);
  const items = draft?.banners.filter((item) => item.tipo === type) ?? [];

  async function perform(run, onSuccess, message) {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setBusy(true);
    setStatus(null);
    try {
      onSuccess(await run());
      if (message) setStatus({ message });
    } catch (error) {
      onAccessError(error);
      if (error.status === 412) {
        setConflict(true);
        setStatus({ error: true, message: "El borrador o la portada cambió. Recarga y revisa antes de volver a guardar." });
      } else {
        setStatus({ error: true, message: adminErrorMessage(error) });
      }
    } finally {
      requestInFlight.current = false;
      setBusy(false);
    }
  }

  const refreshDraft = (result) => { setDraft(result); setEditor(null); setPreview(null); setConflict(false); setConfirmPublish(false); };
  const open = (id) => perform(() => api.cmsDraft(id), refreshDraft);
  const create = () => perform(api.cmsCreate, (result) => { refreshDraft(result); drafts.refresh(); }, "Borrador creado.");
  const reloadForReview = () => perform(() => api.cmsDraft(draft.id), (result) => {
    // Conserva los campos sin guardar. Si el banner fue retirado, permite comenzar otro.
    if (editor && editor.id && !result.banners.some((banner) => banner.id === editor.id)) {
      refreshDraft(result);
      setStatus({ error: true, message: "El banner fue retirado en otra sesión." });
      return;
    }
    setDraft(result);
    setConflict(false);
    setConfirmPublish(false);
    publication.refresh();
    setStatus({ message: "Versión actualizada. Revisa los cambios antes de guardar." });
  });
  const publish = () => perform(() => api.cmsPublish(draft.id, draft.version, publication.data.versionPortada),
    () => { refreshDraft(null); drafts.refresh(); publication.refresh(); }, "Cambios publicados.");
  const recover = (id) => perform(() => api.cmsRestore(id),
    (result) => { refreshDraft(result); drafts.refresh(); }, "Versión anterior copiada a un borrador nuevo.");
  const save = (id, body) => !conflict && perform(() => api.cmsSave(draft.id, draft.version, id, body), refreshDraft, "Banner guardado.");
  const order = (index, step) => !conflict && perform(() => api.cmsOrder(draft.id, draft.version,
    { tipo: type, ids: moveBanner(items, index, step) }), refreshDraft, "Orden actualizado.");

  const commercialPanel = (selection) => commercial.data?.habilitado
    ? <AdminCmsCommercial key={selection} api={api} draft={draft} onAccessError={onAccessError} selection={selection}
        onDraftChanged={(result)=>setDraft((current)=>({...current,version:result.version}))} />
    : commercial.loading ? <p className="manage-skeleton" role="status">Cargando configuración comercial…</p>
      : <p role="status">El CMS comercial no está disponible.</p>;
  if (trade) return <section className="manage-card cms-console">
    <div className="manage-title"><h1>{panel === "campanas" ? "Campañas" : "Promociones"}</h1></div>
    {commercialPanel(panel)}
  </section>;
  if (panel && !configuration) return <section className="manage-card"><h1>Sección no disponible</h1><Link to="/admin/contenido-web">Ir a Contenido web</Link></section>;

  return <section className="manage-card cms-console">
    <header className="manage-title"><div><h1>{configuration ? "Configuración comercial" : "Contenido web"}</h1><p>{configuration ? "Secciones, identidad y pie de página" : "Carrusel y banners de la portada comercial"}</p></div>
      <button type="button" className="manage-primary" disabled={busy || drafts.loading || Boolean(drafts.error)} onClick={create}>Crear borrador</button>
    </header>
    {publication.data?.publicada && <p><span className="manage-badge" data-state="ACTIVO">Publicada</span> Revisión {publication.data.publicada}</p>}
    {drafts.loading && <p role="status">Cargando borradores…</p>}
    {drafts.error && <p className="manage-error" role="alert">{adminErrorMessage(drafts.error)}</p>}
    {status && <p className={status.error ? "manage-error" : "manage-success"} role={status.error ? "alert" : "status"}>{status.message}</p>}
    {drafts.data?.length > 0 && <div className="manage-actions">
      <label>Borrador <select value={draft?.id ?? ""} disabled={busy} onChange={(event) => open(event.target.value)}>
        <option value="" disabled>Seleccionar</option>
        {drafts.data.map(({ id }) => <option value={id} key={id}>Borrador {id}</option>)}
      </select></label>
      {draft && <><span className="manage-badge" data-state="EN_EDICION">Borrador · Versión {draft.version}</span>
        <button type="button" disabled={busy} onClick={reloadForReview}>Recargar borrador</button></>}
    </div>}
    {publication.data?.habilitada && <div className="manage-actions">
      {draft && <button type="button" className="manage-primary" disabled={busy || conflict || Boolean(editor)}
        onClick={() => setConfirmPublish(true)}>Publicar cambios</button>}
      {publication.data.historial.length > 0 && <label>Recuperar versión anterior
        <select value="" disabled={busy} onChange={(event) => recover(event.target.value)}>
          <option value="" disabled>Seleccionar revisión</option>
          {publication.data.historial.map(({ id, fecha }) => <option value={id} key={id}>
            Revisión {id} · {new Date(fecha).toLocaleString("es-PE", { timeZone: "America/Lima" })}
          </option>)}
        </select>
      </label>}
    </div>}
    {confirmPublish && draft && <section className="manage-card" aria-label="Confirmación de publicación">
      <h2>¿Publicar el borrador {draft.id}?</h2>
      <p>El carrusel y los banners vigentes aparecerán en la portada pública.</p>
      <div className="manage-actions">
        <button type="button" className="manage-primary" disabled={busy || conflict} onClick={publish}>Confirmar publicación</button>
        <button type="button" disabled={busy} onClick={() => setConfirmPublish(false)}>Cancelar publicación</button>
      </div>
    </section>}
    {draft && !configuration && <>
      <nav className="manage-actions cms-sections" aria-label="Secciones de contenido">
        {Object.entries(blocks).map(([key, name]) => <button type="button" key={key} aria-pressed={type === key}
          disabled={busy} onClick={() => { setType(key); setEditor(null); setPreview(null); }}>{name}</button>)}
      </nav>
      <div className="manage-title"><h2>{blocks[type]}</h2>
        <button type="button" disabled={busy} onClick={() => setEditor({})}>Nuevo banner</button></div>
      {items.length === 0 && <p>Este bloque no tiene banners.</p>}
      <div className="cms-cards">
        {items.map((item, index) => <article key={item.id} className="cms-card">
          <Thumbnail item={item} api={api} onAccessError={onAccessError} />
          <div><span className="manage-badge">{bannerStatus(item)}</span><h3>{item.titulo}</h3>
            <div className="manage-actions">
              <button type="button" disabled={busy} onClick={() => setEditor(item)}>Editar</button>
              <button type="button" onClick={() => setPreview(item)}>Previsualizar</button>
              <button type="button" disabled={busy || index === 0} aria-label={`Subir ${item.titulo}`} onClick={() => order(index,-1)}>↑</button>
              <button type="button" disabled={busy || index === items.length - 1} aria-label={`Bajar ${item.titulo}`} onClick={() => order(index,1)}>↓</button>
              <button type="button" disabled={busy} onClick={() => {
                if (!conflict && window.confirm("¿Desvincular este banner del borrador? Las imágenes se conservarán.")) {
                  void perform(() => api.cmsRemove(draft.id,draft.version,item.id),refreshDraft,"Banner desvinculado.");
                }
              }}>Retirar</button>
            </div>
          </div>
        </article>)}
      </div>
      {editor && <BannerForm key={editor.id ?? type} item={editor} type={type} api={api} busy={busy || conflict}
        resources={resources.data ?? []} refresh={resources.refresh} onAccessError={onAccessError} onSave={save} onClose={() => setEditor(null)} />}
      {preview && <Preview key={preview.id} item={preview} api={api} onAccessError={onAccessError} />}
    </>}
    {resources.data?.some(({ estado }) => estado === "RESERVADO") && <section>
      <h2>Cargas pendientes</h2>
      {resources.data.filter(({ estado }) => estado === "RESERVADO").map(({ id }) => <div key={id} className="manage-actions">
        <span>Recurso {id}</span>
        <button type="button" disabled={busy} onClick={() => perform(() => api.cmsReconcile(id), (resource) => {
          resources.refresh();
          setStatus({ message: resource.estado === "LISTO" ? "Imagen recuperada." : "Carga pendiente. Reintenta con el mismo archivo." });
        })}>Reconciliar</button>
      </div>)}
    </section>}
    {configuration ? commercialPanel("portada") : commercial.data?.habilitado &&
      <Link className="manage-link" to="/admin/contenido-web/configuracion">Configurar secciones e identidad</Link>}
  </section>;
}

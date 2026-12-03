import { useCallback, useEffect, useState } from "react";
import { adminErrorMessage } from "../services/api/admin.js";
import { useAdminQuery } from "./useAdminQuery.js";

const types = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxBytes = 5 * 1024 * 1024;

function useBlobUrl(blob) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!blob) return undefined;
    const url = URL.createObjectURL(blob);
    setResult({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return result?.blob === blob ? result?.url : undefined;
}

function GalleryPreview({ image, load, onAccessError }) {
  const request = useCallback((signal) => load(image.archivo, signal), [image.archivo, load]);
  const preview = useAdminQuery(request, onAccessError);
  const url = useBlobUrl(preview.data);
  if (preview.error) return <span className="manage-preview-placeholder">Vista no disponible</span>;
  return url ? <img src={url} alt={`Imagen ${image.orden} del producto`} />
    : <span className="manage-preview-placeholder">Cargando vista previa…</span>;
}

export default function AdminImages({ productId, api, onAccessError, onChanged, canUpload=true,canManage=true }) {
  const [gallery, setGallery] = useState(null);
  const [selection, setSelection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [inputVersion, setInputVersion] = useState(0);
  const previewUrl = useBlobUrl(selection?.file);
  const load = useCallback(async (signal) => api.gallery(productId, signal), [api, productId]);
  const query = useAdminQuery(load, onAccessError);
  const data = gallery ?? query.data;
  const items = data?.imagenes ?? [];

  const select = (files) => {
    if (busy || !files.length) return;
    const [file] = files;
    if (files.length > 1 || !types.has(file.type) || file.size > maxBytes || file.size === 0) {
      setSelection(null);
      setFeedback({ error: true, text: "Elige un solo archivo JPEG, PNG o WebP de hasta 5 MiB." });
      return;
    }
    setSelection({ file, key: crypto.randomUUID() });
    setFeedback(null);
  };

  const refresh = () => {
    setGallery(null);
    query.refresh();
  };

  const update = async (action, message, { uploaded = false } = {}) => {
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await action();
      setGallery(updated);
      setFeedback({ text: updated.limpiezaPendiente
        ? "La imagen se desvinculó. La eliminación del archivo queda pendiente de revisión." : message });
      if (uploaded) {
        setSelection(null);
        setInputVersion((n) => n + 1);
      }
      onChanged();
    } catch (error) {
      onAccessError(error);
      if (error.code === "GALLERY_STALE") refresh();
      setFeedback({ error: true, text: adminErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const checkStatus = async () => {
    setBusy(true);
    try {
      const result = await api.uploadStatus(productId, selection.key);
      if (result.estado === "VINCULADA") {
        setSelection(null);
        setInputVersion((n) => n + 1);
        refresh();
        onChanged();
        setFeedback({ text: "La carga anterior quedó vinculada." });
      } else if (result.estado === "RETIRADA") {
        setSelection(null);
        setInputVersion((n) => n + 1);
        refresh();
        setFeedback({ text: "Esta carga se retiró. Selecciona el archivo de nuevo para cargarlo." });
      } else if (result.estado === "NO_DISPONIBLE") {
        setFeedback({ error: true, text: "La imagen quedó vinculada, pero su archivo no está disponible. Recarga la galería." });
      } else {
        setFeedback({ text: "La carga aún no está vinculada. Puedes reintentar con el mismo archivo." });
      }
    } catch (error) {
      onAccessError(error);
      setFeedback({ error: true, text: adminErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  };

  const reorder = (index, direction) => {
    const ids = items.map((image) => image.id);
    [ids[index], ids[index + direction]] = [ids[index + direction], ids[index]];
    void update(() => api.reorderImages(productId, data.revision, ids), "Orden actualizado.");
  };
  const remove = (image) => {
    if (!window.confirm(`¿Quitar la imagen ${image.orden} de este producto?`)) return;
    void update(() => api.removeImage(productId, image.id, data.revision), "Imagen eliminada.");
  };

  return (
    <section className="manage-gallery" aria-label="Galería del producto">
      <h2>Imágenes</h2>
      {query.loading && !data && <p role="status">Cargando imágenes…</p>}
      {query.error && <div className="manage-actions"><p role="alert">{adminErrorMessage(query.error)}</p>
        <button type="button" onClick={refresh}>Reintentar</button></div>}
      {data && <>
        <p>{items.length} de {data.limite} imágenes</p>
        {data.almacenamientoHabilitado && canUpload ? (
          <div className="manage-upload" onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => { event.preventDefault(); if (items.length < data.limite) select(event.dataTransfer.files); }}>
            <label>Seleccionar o arrastrar una imagen
              <input key={inputVersion} type="file" accept="image/jpeg,image/png,image/webp"
                disabled={busy || items.length >= data.limite} onChange={(event) => select(event.target.files)} />
            </label>
            <small>JPEG, PNG o WebP · hasta 5 MiB</small>
            {selection && <div className="manage-actions">
              {previewUrl && <img className="manage-local-preview" src={previewUrl} alt="Archivo seleccionado" />}
              <span>{selection.file.name}</span>
              <button type="button" className="manage-primary" disabled={busy || items.length >= data.limite}
                onClick={() => update(() => api.uploadImage(productId, selection.file, selection.key), "Imagen cargada.", { uploaded: true })}>
                Cargar imagen
              </button>
              {feedback?.error && <button type="button" disabled={busy} onClick={checkStatus}>Consultar carga</button>}
            </div>}
          </div>
        ) : !data.almacenamientoHabilitado && <p>El almacenamiento de imágenes aún no está habilitado.</p>}
        {busy && <progress aria-label="Operación de galería en curso" />}
        {feedback && <p role={feedback.error ? "alert" : "status"}
          className={feedback.error ? "manage-error" : "manage-success"}>{feedback.text}</p>}
        {!!items.length && <ol className="manage-gallery-grid">
          {items.map((image, index) => <li key={image.id}>
            {image.gestionada ? <GalleryPreview image={image} load={api.imagePreview} onAccessError={onAccessError} />
              : <span className="manage-preview-placeholder">Referencia anterior</span>}
            <strong>{image.principal ? "Principal" : `Imagen ${index + 1}`}</strong>
            {canManage && <div className="manage-actions">
              <button type="button" onClick={() => reorder(index, -1)} disabled={busy || index === 0}
                aria-label={`Adelantar imagen ${index + 1}`}>↑</button>
              <button type="button" onClick={() => reorder(index, 1)} disabled={busy || index === items.length - 1}
                aria-label={`Atrasar imagen ${index + 1}`}>↓</button>
              {!image.principal && <button type="button" disabled={busy || !image.gestionada}
                onClick={() => update(() => api.mainImage(productId, image.id, data.revision), "Imagen principal actualizada.")}>
                Hacer principal
              </button>}
              <button type="button" disabled={busy} aria-label={`Quitar imagen ${index + 1}`}
                onClick={() => remove(image)}>Quitar</button>
            </div>}
          </li>)}
        </ol>}
      </>}
    </section>
  );
}

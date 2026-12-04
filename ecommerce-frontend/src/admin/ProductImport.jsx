import { useRef, useState } from "react";
import { adminErrorMessage } from "../services/api/admin.js";
import { downloadProductImportTemplate,parseProductImportFile } from "./productImport.js";

const jsonLimit=30*1024;

export default function ProductImport({api,onAccessError,onImported,onClose}) {
  const input=useRef(null);
  const [fileName,setFileName]=useState("");
  const [rows,setRows]=useState([]);
  const [preview,setPreview]=useState(null);
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  async function selectFile(file) {
    if(!file)return;
    setBusy(true);setError("");setPreview(null);setResult(null);setRows([]);
    try {
      const parsed=await parseProductImportFile(file);
      if(new TextEncoder().encode(JSON.stringify({filas:parsed})).length>jsonLimit){
        throw new Error("Reduce el archivo o divide los productos en lotes de menor tamaño.");
      }
      const data=await api.previewProductImport(parsed);
      setFileName(file.name);setRows(parsed);setPreview(data);
    }catch(failure){
      onAccessError(failure);
      setError(failure.message&&!failure.code?failure.message:adminErrorMessage(failure));
    }finally{setBusy(false);}
  }

  async function confirm() {
    if(!rows.length||!preview?.validas||busy)return;
    setBusy(true);setError("");
    try {
      const data=await api.importProducts(rows);
      setResult(data);setPreview(data);onImported(data);
    }catch(failure){
      onAccessError(failure);setError(adminErrorMessage(failure));
    }finally{setBusy(false);}
  }

  const rowsToShow=result?.filas??preview?.filas??[];
  return <section className="manage-import" aria-labelledby="product-import-title">
    <div className="manage-import-heading"><div><h2 id="product-import-title">Importar productos</h2>
      <p>Revisa cada fila antes de crear productos en edición. No se reemplazan registros existentes.</p></div>
      <button type="button" onClick={onClose} aria-label="Cerrar importación">Cerrar</button></div>
    <div className="manage-actions manage-import-actions">
      <button type="button" onClick={downloadProductImportTemplate}>Descargar plantilla CSV</button>
      <button type="button" className="manage-primary" disabled={busy} onClick={()=>input.current?.click()}>
        {busy?"Procesando…":fileName?"Elegir otro archivo":"Elegir Excel o CSV"}
      </button>
      <input ref={input} type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        hidden onChange={(event)=>{void selectFile(event.target.files?.[0]);event.target.value="";}}/>
    </div>
    {fileName&&<p className="manage-import-file">Archivo: <strong>{fileName}</strong></p>}
    {error&&<p role="alert" className="manage-error">{error}</p>}
    {busy&&<p role="status" className="manage-skeleton">Validando archivo…</p>}
    {preview&&<>
      <p className="manage-import-summary" role="status">
        {result?`${result.importados} productos importados; ${result.rechazadas} filas omitidas.`:
          `${preview.validas} filas listas y ${preview.rechazadas} con errores de ${preview.total}.`}
      </p>
      <div className="manage-table-scroll" tabIndex="0" aria-label="Vista previa de productos importados">
        <table className="manage-table manage-import-table"><thead><tr>
          <th scope="col">Fila</th><th scope="col">SKU</th><th scope="col">Producto</th><th scope="col">Categoría</th>
          <th scope="col">Precio</th><th scope="col">Stock inicial</th><th scope="col">Resultado</th>
        </tr></thead><tbody>{rowsToShow.map((row)=><tr key={row.fila}>
          <td>{row.fila}</td><td>{row.sku||"—"}</td><td>{row.nombre||"—"}</td><td>{row.categoria||"—"}</td>
          <td>{row.precio||"—"}</td><td>{row.stock??"—"}</td>
          <td>{result?.productos?.some((product)=>product.fila===row.fila)?"Importado":row.errores?.length?
            <ul className="manage-import-errors">{row.errores.map((issue,index)=><li key={`${issue.codigo}-${index}`}>{issue.mensaje}</li>)}</ul>:"Listo"}</td>
        </tr>)}</tbody></table>
      </div>
      <p className="manage-import-note">El stock inicial se registra en el historial de inventario. Después de importar, agrega fotografías desde la ficha del producto para conservar la carga segura de imágenes.</p>
      {!result&&<div className="manage-actions"><button type="button" className="manage-primary" disabled={busy||preview.validas===0} onClick={()=>void confirm()}>
        Importar {preview.validas} válidos</button><button type="button" disabled={busy} onClick={onClose}>Cancelar</button></div>}
    </>}
  </section>;
}

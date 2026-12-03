import { useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { buildSpecs, categorySpecs, specDescription, specRows, specUnits } from "./productSpecs.js";

const tabs = [
  ["general","Información general"],["precios","Precios"],["imagenes","Imágenes"],["relaciones","Productos relacionados"],
  ["caracteristicas","Características"],["especificaciones","Especificaciones técnicas"],
  ["inventario","Inventario"],["publicacion","Publicación"],
];

function productPayload(form, specs) {
  const nombre = form.get("nombre").trim();
  if (!nombre) throw new Error("Ingresa un nombre para el producto.");
  return {
    nombre, sku: form.get("sku").trim(), marca: form.get("marca").trim() || null,
    categoriaId: Number(form.get("categoria")), stockMinimo: Number(form.get("stockMinimo")),
    precio: form.get("precio"), precioAnterior: form.get("precioAnterior") || null,
    descripcion: form.get("descripcion").trim() || null, caracteristicas: form.get("caracteristicas").trim() || null,
    especificacionesTecnicas: specs,
  };
}

function SpecFields({ rows, setRows, suggested, sequence }) {
  const change=(id, patch)=>setRows((current)=>current.map((row)=>row.id===id ? {...row,...patch}:row));
  const add=(key="",type="text",units=[])=>{
    const id=sequence.current++;
    setRows((current)=>[...current,{id,key,type,value:type==="boolean" ? "false" : "",unit:units[0] ?? "",units}]);
  };
  return <>
    <div className="manage-actions">
      {suggested.filter(([key])=>!rows.some((row)=>row.key===key)).map(([key,type,units])=>
        <button key={key} type="button" onClick={()=>add(key,type,units)}>Añadir {key}</button>)}
      <button type="button" onClick={()=>add()}>Añadir campo personalizado</button>
    </div>
    {rows.map((row,index)=><div className="manage-fields manage-spec-row" key={row.id}>
      <label>Campo {index+1}<input value={row.key} maxLength={100} onChange={(e)=>change(row.id,{key:e.target.value})} /></label>
      {row.type==="existing" ? <p className="manage-wide">Valor existente · {specDescription(row.value)}</p> : <>
        <label>Tipo<select value={row.type} onChange={(e)=>change(row.id,{type:e.target.value,value:e.target.value==="boolean"?"false":"",unit:"",units:[]})}>
          <option value="text">Texto</option><option value="number">Número</option><option value="boolean">Sí o no</option>
        </select></label>
        {row.type==="boolean" ? <label>Valor<select value={row.value} onChange={(e)=>change(row.id,{value:e.target.value})}>
          <option value="true">Sí</option><option value="false">No</option></select></label> :
          <label>Valor<input value={row.value} inputMode={row.type==="number" ? "decimal" : "text"} maxLength={1000}
            onChange={(e)=>change(row.id,{value:e.target.value})} /></label>}
        {row.type==="number" && <label>Unidad<select value={row.unit} onChange={(e)=>change(row.id,{unit:e.target.value})}>
          <option value="">Sin unidad</option>
          {(row.units?.length ? row.units : specUnits).map((unit)=><option key={unit}>{unit}</option>)}
        </select></label>}
      </>}
      <button type="button" aria-label={`Retirar campo ${row.key || index+1}`} onClick={()=>setRows((current)=>current.filter((r)=>r.id!==row.id))}>Retirar</button>
    </div>)}
  </>;
}

export default function ProductForm({ product,categories,saving,onSave,onClose,images,publication,relations,rights }) {
  const id=useId();
  const [tab,setTab]=useState("general");
  const [imagesVisited,setImagesVisited]=useState(false);
  const [category,setCategory]=useState(String(product?.categoriaId ?? ""));
  const [validation,setValidation]=useState("");
  const [rows,setRows]=useState(()=>specRows(product?.especificacionesTecnicas));
  const sequence=useRef(rows.length);
  const tabButtons=useRef({});
  const activate=(name,focus=false)=>{
    setTab(name);
    if (name==="imagenes") setImagesVisited(true);
    if (focus) tabButtons.current[name]?.focus();
  };
  const submit = (event) => {
    event.preventDefault();
    const form=event.currentTarget;
    const field=[...form.elements].find((el)=>el.willValidate&&!el.validity.valid);
    if (field) {
      const section=field.closest("[data-product-section]")?.dataset.productSection;
      if (section) activate(section);
      requestAnimationFrame(()=>{field.focus();field.reportValidity();});
      return;
    }
    let specs;
    try { specs=buildSpecs(rows); }
    catch(error){activate("especificaciones",true);setValidation(error.message);return;}
    try {
      const input=productPayload(new FormData(form),specs);
      if (!rights.stock) delete input.stockMinimo;
      if (product && !rights.prices) { delete input.precio; delete input.precioAnterior; }
      if (product && !rights.fields) for (const field of ["nombre","sku","marca","categoriaId","descripcion","caracteristicas","especificacionesTecnicas"]) delete input[field];
      setValidation("");
      if (!writable) return;
      onSave(product?.id,product ? {...input,version:product.version} : input);
    } catch(error){activate("general",true);setValidation(error.message);}
  };
  const panel=(name,children)=><div role="tabpanel" id={id+"-"+name} aria-labelledby={id+"-tab-"+name}
    data-product-section={name} hidden={tab!==name}>{children}</div>;

  const visibleTabs=tabs.filter(([name])=>name!=="relaciones" || Boolean(relations));
  const writable=!product || rights.fields || rights.prices || rights.stock;

  return <div className="manage-form">
    <h2>{product ? `Editar ${product.nombre}` : "Nuevo producto"}</h2>
    <div role="tablist" aria-label="Edición del producto" className="manage-product-tabs" onKeyDown={(event)=>{
      const index=visibleTabs.findIndex(([name])=>name===tab);
      const next={ArrowRight:(index+1)%visibleTabs.length,ArrowLeft:(index+visibleTabs.length-1)%visibleTabs.length,Home:0,End:visibleTabs.length-1}[event.key];
      if (next!==undefined){event.preventDefault();activate(visibleTabs[next][0],true);}
    }}>
      {visibleTabs.map(([name,label])=><button key={name} type="button" role="tab" id={id+"-tab-"+name} aria-controls={id+"-"+name}
        aria-selected={tab===name} tabIndex={tab===name?0:-1} ref={(node)=>{tabButtons.current[name]=node;}}
        onClick={()=>activate(name)}>{label}</button>)}
    </div>
    <form onSubmit={submit} noValidate>
      <fieldset className="manage-product-panels" disabled={saving}>
        {panel("general",<div className="manage-fields">
          <label>Nombre<input name="nombre" maxLength={150} required defaultValue={product?.nombre} /></label>
          <label>SKU<input name="sku" maxLength={50} pattern={"[A-Za-z0-9][A-Za-z0-9._\\-]{0,49}"} required defaultValue={product?.sku} readOnly={product?.estado==="ACTIVO"} /></label>
          <label>Marca<input name="marca" maxLength={100} defaultValue={product?.marca ?? ""} /></label>
          <label>Categoría<select name="categoria" required value={category} onChange={(e)=>setCategory(e.target.value)}>
            <option value="">Selecciona una categoría</option>{categories.map(({id,nombre})=><option value={id} key={id}>{nombre}</option>)}
          </select></label>
          <label className="manage-wide">Descripción<textarea name="descripcion" maxLength={6000} defaultValue={product?.descripcion ?? ""} /></label>
        </div>)}
        {panel("precios",<div className="manage-fields">
          <label>Precio (PEN)<input name="precio" readOnly={!rights.prices} type="number" required min="0.01" max="99999999.99" step="0.01" defaultValue={product?.precio} /></label>
          <label>Precio anterior (PEN)<input name="precioAnterior" readOnly={!rights.prices} type="number" min="0.01" max="99999999.99" step="0.01" defaultValue={product?.precioAnterior ?? ""} /></label>
        </div>)}
        {panel("caracteristicas",<div className="manage-fields"><label className="manage-wide">Características<textarea name="caracteristicas" maxLength={6000} defaultValue={product?.caracteristicas ?? ""} /></label></div>)}
        {panel("especificaciones",<SpecFields rows={rows} setRows={setRows} suggested={categorySpecs(categories.find((item)=>String(item.id)===category)?.nombre)} sequence={sequence} />)}
        {panel("inventario",<div className="manage-fields">
          <label>Stock mínimo<input name="stockMinimo" readOnly={!rights.stock} type="number" required min={1} max={2147483647} step={1} defaultValue={product?.stockMinimo ?? 5} /></label>
          <label>Stock disponible<input readOnly value={product?.stock ?? 0} /></label>
          {product && <Link to="/admin/inventario">Registrar movimiento desde Inventario</Link>}
        </div>)}
      </fieldset>
      {validation && <p role="alert" className="manage-error">{validation}</p>}
      <div className="manage-actions" hidden={["imagenes","publicacion","relaciones"].includes(tab)}>
        {writable && <button className="manage-primary" type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar producto"}</button>}
        <button type="button" onClick={onClose} disabled={saving}>Cancelar</button>
      </div>
    </form>
    {panel("imagenes",imagesVisited && (images || <p>Guarda el producto para gestionar sus imágenes.</p>))}
    {panel("relaciones",tab==="relaciones" && (relations || <p>Guarda el producto para gestionar sus relaciones.</p>))}
    {panel("publicacion",publication || <p>Guarda el producto antes de publicarlo.</p>)}
    {["imagenes","publicacion","relaciones"].includes(tab) && <button type="button" onClick={onClose} disabled={saving}>Cerrar ficha</button>}
  </div>;
}

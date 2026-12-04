import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../services/api/client.js";
import { adminErrorMessage } from "../services/api/admin.js";
import { useAdminQuery } from "./useAdminQuery.js";
import StoreCmsSections from "../store/StoreCmsSections.jsx";
import ProductPicker from "./ProductPicker.jsx";
import { formatPEN } from "../utils/formatPEN";
import { limaInput } from "./cmsEditor.js";

const sections = {
  CARRUSEL:["Carrusel",5],BANNERS_SECUNDARIOS:["Banners secundarios",3],CATEGORIAS:["Categorías destacadas",8],
  OFERTAS:["Ofertas",4],MARCAS:["Marcas destacadas",6],BANNER_INTERMEDIO:["Banner intermedio",1],
  DESTACADOS:["Productos destacados",4],NUEVOS:["Nuevos ingresos",4],
};

const options = async (signal) => {
  const [categorias,marcas] = await Promise.all([
    apiRequest("/categorias",{signal}),apiRequest("/marcas",{signal}),
  ]);
  return {
    CATEGORIAS:categorias.map((c)=>[String(c.id),c.nombre]),
    MARCAS:marcas.map((m)=>[m.nombre.trim().toLowerCase(),m.nombre]),
  };
};
const normalized = (result) => {
  const items = result.secciones.filter((s) => sections[s.tipo]).map((s) => ({...s,items:s.items ?? []}));
  return {...result,secciones:[...items,...Object.entries(sections).filter(([tipo])=>!items.some((s)=>s.tipo===tipo))
    .map(([tipo,[,limite]])=>({tipo,titulo:null,visible:false,limite,items:[]}))]};
};
const selectValues = (event) => Array.from(event.target.selectedOptions, (option) => option.value);
const nullable = (value) => value || null;
const localDate = (value) => value ? new Date(value+"-05:00").toISOString() : "";

function Notice({ error }) {
  return error ? <p role="alert" className="manage-error">{adminErrorMessage(error)}</p> : null;
}

function CommercialPreview({ preview, api }) {
  const [media,setMedia]=useState(null);
  const [mobile,setMobile]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    const urls=new Map();
    const ids=[...new Set(preview.secciones.flatMap((section)=>section.items
      .flatMap((item)=>[item.escritorioId,item.movilId]).filter(Boolean)))];
    const load=async (key,task)=>{
      const blob=await task(controller.signal);
      if (!controller.signal.aborted) urls.set(key,URL.createObjectURL(blob));
    };
    const jobs=ids.map((id)=>load(id,(signal)=>api.cmsImage(id,signal)));
    if (preview.identidad.logoId) jobs.push(load("logo",(signal)=>api.cmsLogo(preview.identidad.logoId,signal)));
    void Promise.allSettled(jobs).then((results)=>{
      if (!controller.signal.aborted) setMedia({preview,urls,failed:results.some((result)=>result.status==="rejected")});
    });
    return ()=>{controller.abort();for (const url of urls.values()) URL.revokeObjectURL(url);};
  },[api,preview]);
  const current=media?.preview===preview ? media : null;
  const blocks=(tipo)=>preview.secciones.find((s)=>s.tipo===tipo)?.items.map((item,index)=>{
    const url=current?.urls.get(mobile ? item.movilId : item.escritorioId);
    return {id:item.id,order:index,title:item.titulo,subtitle:item.subtitulo,kicker:item.rotulo,
      action:item.textoBoton,target:item.destino,
      image:{desktop:url,alt:mobile ? item.altMovil : item.altEscritorio}};
  }) ?? [];
  return <section className="cms-preview" aria-label="Vista previa comercial privada">
    <div className="manage-actions">
      <button type="button" aria-pressed={!mobile} onClick={()=>setMobile(false)}>Escritorio</button>
      <button type="button" aria-pressed={mobile} onClick={()=>setMobile(true)}>Móvil</button>
    </div>
    <h3>{preview.identidad.nombre}</h3>
    {!current && <p role="status">Cargando imágenes de la vista previa…</p>}
    {current?.failed && <p role="alert">Algunas imágenes de la vista previa no están disponibles.</p>}
    <div className={`store-home cms-preview-frame${mobile ? " cms-preview-mobile" : ""}`} inert>
      {current?.urls.get("logo") && <img className="store-cms-logo" alt="" src={current.urls.get("logo")} />}
      <StoreCmsSections layout={{secciones:preview.secciones.filter((s)=>s.visible && s.items.length)}}
        carousel={blocks("CARRUSEL")} secondary={blocks("BANNERS_SECUNDARIOS")}
        middle={blocks("BANNER_INTERMEDIO")} autoplay={false} />
      {preview.identidad.footer && <p>{preview.identidad.footer}</p>}
    </div>
  </section>;
}

function LayoutForm({ api,onAccessError, initial, choices, logos, save, loadPreview, upload, busy }) {
  const [config,setConfig] = useState(() => normalized(initial));
  const [preview,setPreview] = useState(null);
  const [uploadAttempt,setUploadAttempt] = useState(null);
  const change = (patch) => setConfig((current)=>({...current,...patch}));
  const changeSection = (index,patch) => change({secciones:config.secciones.map((s,i)=>i===index ? {...s,...patch} : s)});
  const move = (index, step) => {
    const next=[...config.secciones];[next[index],next[index+step]]=[next[index+step],next[index]];
    change({secciones:next});
  };
  return <form className="manage-editor cms-form" onSubmit={(event)=>{
    event.preventDefault();
    const {secciones,nombre,logoId,footer,email,telefono,enlaces}=config;
    save({secciones,nombre,logoId,footer,email,telefono,enlaces});
  }}>
    <fieldset disabled={busy}><legend>Identidad y pie de página</legend>
      <label>Nombre de la tienda<input maxLength={100} required value={config.nombre} onChange={(e)=>change({nombre:e.target.value})} /></label>
      <label>Logo<select value={config.logoId ?? ""} onChange={(e)=>change({logoId:nullable(e.target.value)})}>
        <option value="">Identidad predeterminada</option>
        {logos.filter((logo)=>logo.estado==="LISTO").map((logo)=><option key={logo.id} value={logo.id}>Logo {logo.id}</option>)}
      </select></label>
      <label>Archivo del logo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e)=>{
        const file=e.target.files[0];setUploadAttempt(file ? {file,key:crypto.randomUUID()} : null);
      }} /></label>
      {uploadAttempt && <button type="button" onClick={()=>upload(uploadAttempt,(id)=>{change({logoId:id});setUploadAttempt(null);})}>Cargar logo</button>}
      <label>Texto del footer<textarea maxLength={500} value={config.footer ?? ""} onChange={(e)=>change({footer:nullable(e.target.value)})} /></label>
      <label>Correo de contacto<input type="email" value={config.email ?? ""} onChange={(e)=>change({email:nullable(e.target.value)})} /></label>
      <label>Teléfono<input type="tel" value={config.telefono ?? ""} onChange={(e)=>change({telefono:nullable(e.target.value)})} /></label>
      {config.enlaces.map((link,index)=><fieldset key={index}><legend>Enlace {index+1}</legend>
        {Object.keys(link).filter((key)=>["tipo","etiqueta","descripcion","destino"].includes(key)).map((key)=>{
          const update=(value)=>change({enlaces:config.enlaces.map((item,i)=>i===index ? {...item,[key]:value} : item)});
          return <label key={key}>{key}{key==="tipo" ? <select value={link.tipo} onChange={(e)=>update(e.target.value)}>
            {["AYUDA","POLITICA","RED","BENEFICIO"].map((tipo)=><option key={tipo}>{tipo}</option>)}
          </select> : <input value={link[key] ?? ""} required={key==="etiqueta"}
            onChange={(e)=>update(key==="etiqueta" ? e.target.value : nullable(e.target.value))} />}</label>;
        })}
        <button type="button" onClick={()=>change({enlaces:config.enlaces.filter((_,i)=>i!==index)})}>Retirar enlace</button>
      </fieldset>)}
      <button type="button" disabled={config.enlaces.length>=20} onClick={()=>change({enlaces:[...config.enlaces,
        {tipo:"AYUDA",etiqueta:"",descripcion:null,destino:null}]})}>Añadir enlace</button>
    </fieldset>
    <fieldset disabled={busy}><legend>Orden y visibilidad de secciones</legend>
      {config.secciones.map((s,i)=><fieldset key={s.tipo}><legend>{sections[s.tipo][0]}</legend>
        <label><input type="checkbox" checked={s.visible} disabled={s.tipo==="CARRUSEL"} onChange={(e)=>changeSection(i,{visible:e.target.checked})} /> Visible</label>
        <button type="button" disabled={!i} onClick={()=>move(i,-1)}>Subir {sections[s.tipo][0]}</button>
        <button type="button" disabled={i===config.secciones.length-1} onClick={()=>move(i,1)}>Bajar {sections[s.tipo][0]}</button>
        <label>Título<input value={s.titulo ?? ""} maxLength={120} onChange={(e)=>changeSection(i,{titulo:nullable(e.target.value)})} /></label>
        <label>Límite<input type="number" min={1} max={s.tipo.startsWith("BANNER") || s.tipo==="CARRUSEL" ? sections[s.tipo][1] : s.tipo==="CATEGORIAS" ? 8 : s.tipo==="MARCAS" ? 6 : 12}
          value={s.limite} onChange={(e)=>changeSection(i,{limite:Number(e.target.value)})} /></label>
        {s.tipo==="DESTACADOS" && <ProductPicker api={api} onAccessError={onAccessError}
          value={s.items} onChange={(items)=>changeSection(i,{items})} limit={s.limite} disabled={busy} />}
        {choices[s.tipo] && <label>Seleccionar {sections[s.tipo][0].toLowerCase()}
          <select multiple value={s.items} onChange={(e)=>changeSection(i,{items:selectValues(e)})}>
            {[...choices[s.tipo],...s.items.filter((id)=>!choices[s.tipo].some(([value])=>value===id)).map((id)=>[id,id])].map(([id,label])=>
              <option value={id} key={id}>{label}</option>)}
          </select>
        </label>}
      </fieldset>)}
    </fieldset>
    <div className="manage-actions">
      <button type="submit" className="manage-primary" disabled={busy}>Guardar configuración</button>
      <button type="button" disabled={busy} onClick={()=>loadPreview(setPreview)}>Vista previa de la configuración guardada</button>
    </div>
    {preview && <CommercialPreview preview={preview} api={api} />}
  </form>;
}

function tradeStatus(item, campaigns) {
  if (item.estado!=="HABILITADA") return {BORRADOR:"Borrador",DESACTIVADA:"Desactivada",ARCHIVADA:"Archivada"}[item.estado] ?? item.estado;
  const now=Date.now();
  const linked=item.campana ? campaigns.find(({id})=>id===item.campana) : null;
  if (now>=Date.parse(item.fin) || (linked && now>=Date.parse(linked.fin))) return "Vencida";
  if (item.campana && linked?.estado!=="HABILITADA") return "Campaña no habilitada";
  return now<Date.parse(item.inicio) || (linked && now<Date.parse(linked.inicio)) ? "Programada" : "Vigente";
}

function PriceQuote({ api, selected, type, value, onAccessError }) {
  const [snapshot,setSnapshot]=useState(null);
  const fingerprint=JSON.stringify([type,value,selected]);
  const request=useCallback((signal)=>snapshot?.key===fingerprint
    ? api.cmsQuote(snapshot.payload,signal) : Promise.resolve(null),[api,fingerprint,snapshot]);
  const result=useAdminQuery(request,onAccessError);
  const canQuote=selected.length>0 && /^\d{1,8}(?:\.\d{1,2})?$/.test(value) && Number(value)>0 &&
    (type!=="PORCENTAJE" || Number(value)<100);
  return <div className="manage-price-quote">
    <button type="button" disabled={!canQuote} onClick={()=>setSnapshot({
      key:fingerprint,payload:{productos:selected.map(Number),tipo:type,valor:value},
    })}>Calcular precios</button>
    {snapshot?.key===fingerprint && result.loading && <p role="status">Calculando precios…</p>}
    <Notice error={result.error} />
    {result.data?.length>0 && <div className="manage-table-scroll" tabIndex={0} aria-label="Vista previa de precios">
      <table className="manage-table" aria-label="Vista previa de precios"><thead><tr><th>Producto</th><th>Base</th><th>Vigente</th><th>Descuento propuesto</th><th>Precio propuesto</th></tr></thead>
        <tbody>{result.data.map((row)=><tr key={row.id}><th scope="row">{row.nombre}</th><td>{formatPEN(row.base)}</td>
          <td>{formatPEN(row.vigente)}</td><td>{row.descuento ? formatPEN(row.descuento) : "—"}</td>
          <td>{row.propuesto ? formatPEN(row.propuesto) : "Sin rebaja aplicable"}</td></tr>)}</tbody></table>
    </div>}
  </div>;
}

function TradeForm({ list, api, onAccessError, busy, save, clase, item }) {
  const campaign = clase === "campanas";
  const [type,setType] = useState(item?.tipo ?? "PORCENTAJE");
  const [value,setValue]=useState(String(item?.porcentaje ?? item?.precio_fijo ?? ""));
  const [selected,setSelected] = useState(item?.productos.map(String) ?? []);
  return <form className="manage-editor cms-form" onSubmit={(event)=>{
    event.preventDefault();
    const f=new FormData(event.currentTarget);
    const body={nombre:f.get("nombre"),inicio:localDate(f.get("inicio")),fin:localDate(f.get("fin")),
      estado:f.get("estado") ?? "BORRADOR",productos:selected.map(Number)};
    if (campaign) body.descripcion=nullable(f.get("descripcion"));
    else Object.assign(body,{campana:nullable(f.get("campana")),tipo:type,prioridad:Number(f.get("prioridad")),
      porcentaje:type==="PORCENTAJE" ? Number(f.get("valor")) : null,precio_fijo:type==="PRECIO_FIJO" ? Number(f.get("valor")) : null});
    if (body.estado==="HABILITADA" && !window.confirm("¿Habilitar esta operación comercial en las fechas indicadas?")) return;
    save(clase,item,body);
  }}>
    <fieldset disabled={busy}><legend>{campaign ? "Campaña" : "Promoción"}</legend>
      <label>Nombre<input name="nombre" required maxLength={120} defaultValue={item?.nombre} /></label>
      {campaign ? <label>Descripción<textarea name="descripcion" maxLength={500} defaultValue={item?.descripcion ?? ""} /></label> : <>
        <label>Campaña<select name="campana" defaultValue={item?.campana ?? ""}><option value="">Sin campaña</option>
          {list.campanas.map((c)=><option value={c.id} key={c.id}>{c.nombre}</option>)}</select></label>
        <label>Tipo<select value={type} onChange={(e)=>{setType(e.target.value);setValue("");}}>
          <option value="PORCENTAJE">Porcentaje</option><option value="PRECIO_FIJO">Precio fijo</option></select></label>
        <label>Valor<input name="valor" key={type} type="number" step=".01" required min=".01"
          max={type==="PORCENTAJE" ? 99.99 : 99999999.99}
          value={value} onChange={(e)=>setValue(e.target.value)} /></label>
        <label>Prioridad<input name="prioridad" type="number" min={0} max={100} defaultValue={item?.prioridad ?? 0} /></label>
      </>}
      <label>Inicio en Lima<input name="inicio" type="datetime-local" required defaultValue={limaInput(item?.inicio)} /></label>
      <label>Fin en Lima<input name="fin" type="datetime-local" required defaultValue={limaInput(item?.fin)} /></label>
      <ProductPicker api={api} onAccessError={onAccessError} value={selected} onChange={setSelected} disabled={busy} />
      {!campaign && <PriceQuote api={api} onAccessError={onAccessError} selected={selected} type={type} value={value} />}
      {item && <label>Estado<select name="estado" defaultValue={item.estado}>
        <option value="BORRADOR">Borrador</option><option value="HABILITADA">Habilitada</option>
        <option value="DESACTIVADA">Desactivada</option>
      </select></label>}
      <button type="submit" className="manage-primary" disabled={!selected.length}>{item ? "Guardar cambios" : "Crear borrador comercial"}</button>
    </fieldset>
  </form>;
}

export default function AdminCmsCommercial({ api,draft,onDraftChanged,onAccessError,selection }) {
  const loadConfig=useCallback((signal)=>draft?.id ? api.cmsConfig(draft.id,signal) : Promise.resolve(null),[api,draft]);
  const layout=useAdminQuery(loadConfig,onAccessError);
  const trade=useAdminQuery(api.cmsTrade,onAccessError);
  const logos=useAdminQuery(api.cmsLogos,onAccessError);
  const choices=useAdminQuery(options,onAccessError);
  const [editing,setEditing]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(null);
  const [message,setMessage]=useState("");
  async function run(task,changed,notice) {
    if (busy) return;
    setBusy(true);setError(null);setMessage("");
    try { changed(await task());setMessage(notice ?? ""); }
    catch (failure) { onAccessError(failure);setError(failure); }
    finally { setBusy(false); }
  }
  return <section className="manage-card" aria-label="CMS comercial">
    <h2>{selection==="portada" ? "Secciones e identidad" : selection==="campanas" ? "Gestión de campañas" : "Gestión de promociones"}</h2>
    <Notice error={error ?? choices.error ?? (selection==="portada" ? layout.error ?? logos.error : trade.error)} />
    {message && <p role="status">{message}</p>}
    {selection==="portada" && (!draft ? <p>Selecciona un borrador para configurar el inicio.</p> :
      layout.data && choices.data && <LayoutForm api={api} onAccessError={onAccessError} key={draft.id+":"+layout.data.version} initial={layout.data}
        choices={choices.data} logos={logos.data ?? []} busy={busy}
        save={(body)=>run(()=>api.cmsSaveConfig(draft.id,layout.data.version,body),onDraftChanged,"Configuración guardada.")}
        loadPreview={(accept)=>run(()=>api.cmsCommercialPreview(draft.id),accept)}
        upload={({file,key},accept)=>run(()=>api.cmsUploadLogo(file,key),(logo)=>{logos.refresh();accept(logo.id);},"Logo listo.")} />)}
    {selection!=="portada" && trade.data && <>
      <label>Editar o crear<select value={editing} disabled={busy} onChange={(e)=>setEditing(e.target.value)}>
        <option value="">Crear</option>
        {trade.data[selection].map((item)=><option value={item.id} key={item.id}>{item.nombre} · {tradeStatus(item,trade.data.campanas)}</option>)}
      </select></label>
      <TradeForm key={selection+":"+editing+":"+(trade.data[selection].find((x)=>x.id===editing)?.version ?? "")}
        list={trade.data} api={api} onAccessError={onAccessError} clase={selection} busy={busy}
        item={trade.data[selection].find((x)=>x.id===editing)}
        save={(clase,item,body)=>run(()=>api.cmsSaveTrade(clase,item?.id,item?.version,body),
          (result)=>{trade.refresh();setEditing(result.id);},"Operación guardada.")} />
    </>}
  </section>;
}

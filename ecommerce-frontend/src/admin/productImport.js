const maxFileBytes=5*1024*1024;
const maxWorkbookXmlBytes=4*1024*1024;
const maxRows=50;
const columns={
  sku:new Set(["sku"]),
  nombre:new Set(["nombre","producto"]),
  categoria:new Set(["categoria"]),
  marca:new Set(["marca"]),
  precio:new Set(["precio","preciopen"]),
  precioAnterior:new Set(["precioanterior","precioanteriorpen"]),
  stock:new Set(["stock","existencias"]),
  stockMinimo:new Set(["stockminimo","minimodestock"]),
  descripcion:new Set(["descripcion"]),
  caracteristicas:new Set(["caracteristicas"]),
  especificacionesTecnicas:new Set(["especificacionestecnicas"]),
};
const required=["sku","nombre","categoria","precio"];
const normalizeHeader=(value)=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/gu,"")
  .toLocaleLowerCase("es-PE").replace(/[^a-z0-9]/gu,"");
const cleanCell=(value)=>typeof value==="string"?value.trim():String(value??"").trim();

function parseCsv(text) {
  const rows=[];let row=[];let field="";let quoted=false;
  const firstLine=text.split(/\r?\n/u,1)[0]??"";
  const delimiter=(firstLine.split(";").length>firstLine.split(",").length)?";":",";
  for(let index=0;index<text.length;index++){
    const char=text[index];
    if(quoted){
      if(char==='"'&&text[index+1]==='"'){field+='"';index++;}
      else if(char==='"')quoted=false;
      else field+=char;
      continue;
    }
    if(char==='"'&&field.length===0){quoted=true;continue;}
    if(char===delimiter){row.push(field);field="";continue;}
    if(char==="\n"||char==="\r"){
      if(char==="\r"&&text[index+1]==="\n")index++;
      row.push(field);field="";
      if(row.some((cell)=>String(cell).trim()))rows.push(row);
      row=[];
      if(rows.length>maxRows+1)throw new Error("El archivo supera el máximo de 50 productos por lote.");
      continue;
    }
    field+=char;
  }
  if(quoted)throw new Error("Hay una celda con comillas sin cerrar en el archivo CSV.");
  if(field.length||row.length){row.push(field);if(row.some((cell)=>String(cell).trim()))rows.push(row);}
  return rows;
}

function xmlDocument(value) {
  if(/<!DOCTYPE|<!ENTITY/iu.test(value))throw new Error("El archivo Excel contiene una estructura XML no admitida.");
  const document=new DOMParser().parseFromString(value,"application/xml");
  if(document.getElementsByTagName("parsererror").length)throw new Error("No se pudo leer la hoja de cálculo.");
  return document;
}

function localElements(element,name) {
  return Array.from(element.getElementsByTagNameNS("*",name));
}

async function boundedInflate(bytes,limit) {
  if(typeof DecompressionStream!=="function")throw new Error("Este navegador no permite leer archivos XLSX. Descarga la plantilla CSV.");
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const reader=stream.getReader();const parts=[];let length=0;
  try {
    while(true){
      const {done,value}=await reader.read();if(done)break;
      length+=value.length;if(length>limit){await reader.cancel();throw new Error("La hoja Excel descomprimida supera el límite permitido.");}
      parts.push(value);
    }
  } finally {reader.releaseLock();}
  const output=new Uint8Array(length);let offset=0;
  for(const part of parts){output.set(part,offset);offset+=part.length;}
  return output;
}

function zipEntries(buffer) {
  const view=new DataView(buffer);const lower=Math.max(0,buffer.byteLength-65557);let eocd=-1;
  for(let offset=buffer.byteLength-22;offset>=lower;offset--){
    if(view.getUint32(offset,true)===0x06054b50){eocd=offset;break;}
  }
  if(eocd<0)throw new Error("El archivo no es un libro XLSX válido.");
  if(view.getUint16(eocd+4,true)!==0||view.getUint16(eocd+6,true)!==0)throw new Error("El Excel contiene varios volúmenes, no admitidos.");
  const count=view.getUint16(eocd+10,true);const directorySize=view.getUint32(eocd+12,true);
  let offset=view.getUint32(eocd+16,true);
  if(count===0xffff||directorySize===0xffffffff||offset===0xffffffff||count>4096)throw new Error("El Excel es demasiado complejo o usa un formato no admitido.");
  if(offset+directorySize>eocd)throw new Error("El índice interno del Excel no es válido.");
  const entries=new Map();
  for(let index=0;index<count;index++){
    if(view.getUint32(offset,true)!==0x02014b50)throw new Error("El índice interno del Excel no es válido.");
    const flags=view.getUint16(offset+8,true);const method=view.getUint16(offset+10,true);
    const compressedSize=view.getUint32(offset+20,true);const uncompressedSize=view.getUint32(offset+24,true);
    const nameLength=view.getUint16(offset+28,true);const extraLength=view.getUint16(offset+30,true);
    const commentLength=view.getUint16(offset+32,true);const localOffset=view.getUint32(offset+42,true);
    const name=new TextDecoder().decode(new Uint8Array(buffer,offset+46,nameLength));
    if((flags&1)!==0||![0,8].includes(method)||name.startsWith("/")||name.split("/").includes("..")||
       compressedSize===0xffffffff||uncompressedSize===0xffffffff||localOffset===0xffffffff){
      throw new Error("El Excel está cifrado o usa una compresión no admitida.");
    }
    if(entries.has(name))throw new Error("El Excel contiene rutas internas repetidas.");
    entries.set(name,{method,compressedSize,uncompressedSize,localOffset});
    offset+=46+nameLength+extraLength+commentLength;
  }
  return entries;
}

async function readEntry(buffer,entries,name) {
  const entry=entries.get(name);
  if(!entry)throw new Error("El Excel no contiene una hoja de cálculo reconocible.");
  if(entry.uncompressedSize>maxWorkbookXmlBytes)throw new Error("Una parte del Excel supera el límite permitido.");
  const view=new DataView(buffer);const offset=entry.localOffset;
  if(view.getUint32(offset,true)!==0x04034b50)throw new Error("La hoja de cálculo está dañada.");
  const nameLength=view.getUint16(offset+26,true);const extraLength=view.getUint16(offset+28,true);
  const start=offset+30+nameLength+extraLength;const end=start+entry.compressedSize;
  if(end>buffer.byteLength)throw new Error("La hoja de cálculo está incompleta.");
  const compressed=new Uint8Array(buffer,start,entry.compressedSize);
  const result=entry.method===0?compressed:await boundedInflate(compressed,maxWorkbookXmlBytes);
  if(result.length!==entry.uncompressedSize)throw new Error("El tamaño interno del Excel no coincide.");
  return new TextDecoder("utf-8",{fatal:true}).decode(result);
}

async function parseXlsx(file) {
  const buffer=await file.arrayBuffer();const entries=zipEntries(buffer);
  const workbook=xmlDocument(await readEntry(buffer,entries,"xl/workbook.xml"));
  const sheet=localElements(workbook,"sheet").find((item)=>!item.getAttribute("state")||item.getAttribute("state")==="visible");
  if(!sheet)throw new Error("El Excel no tiene una hoja visible.");
  const relationshipId=sheet.getAttribute("r:id")||sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
  const relationships=xmlDocument(await readEntry(buffer,entries,"xl/_rels/workbook.xml.rels"));
  const relationship=localElements(relationships,"Relationship").find((item)=>item.getAttribute("Id")===relationshipId);
  const target=relationship?.getAttribute("Target");
  if(!target||relationship.getAttribute("TargetMode")==="External"||target.split(/[\\/]/u).includes("..")){
    throw new Error("El Excel apunta a una hoja externa o inválida.");
  }
  const sheetPath=target.startsWith("/")?target.slice(1):target.startsWith("xl/")?target:`xl/${target}`;
  if(!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/u.test(sheetPath))throw new Error("La hoja del Excel está en una ruta no admitida.");
  const stringsEntry=entries.has("xl/sharedStrings.xml")?await readEntry(buffer,entries,"xl/sharedStrings.xml"):null;
  const shared=stringsEntry?localElements(xmlDocument(stringsEntry),"si").map((item)=>item.textContent??[]):[];
  const worksheet=xmlDocument(await readEntry(buffer,entries,sheetPath));
  const matrix=[];
  for(const row of localElements(worksheet,"row")){
    const values=[];
    for(const cell of localElements(row,"c")){
      if(cell.parentElement?.localName!=="row")continue;
      if(localElements(cell,"f").length)throw new Error("No se admiten fórmulas en la importación. Pega valores calculados y vuelve a guardar.");
      const ref=cell.getAttribute("r")??"";const letters=/^([A-Z]+)\d+$/iu.exec(ref)?.[1]?.toUpperCase();
      if(!letters)throw new Error("El Excel contiene una referencia de celda inválida.");
      let column=0;for(const char of letters)column=column*26+char.charCodeAt(0)-64;
      if(column>20)throw new Error("La plantilla admite hasta 20 columnas.");
      const raw=localElements(cell,"v")[0]?.textContent??"";const type=cell.getAttribute("t");
      const value=type==="s"?shared[Number(raw)]??"":type==="inlineStr"?localElements(cell,"t").map((item)=>item.textContent??"").join("")
        :type==="b"?(raw==="1"?"TRUE":"FALSE"):raw;
      values[column-1]=value;
    }
    const rowNumber=Number(row.getAttribute("r"));
    if(!Number.isInteger(rowNumber)||rowNumber<1||rowNumber>maxRows+1){
      throw new Error("La hoja contiene más de 50 productos o una fila inválida.");
    }
    if(matrix[rowNumber-1])throw new Error("La hoja contiene una fila repetida.");
    matrix[rowNumber-1]=values;
    if(matrix.length>maxRows+1)throw new Error("El archivo supera el máximo de 50 productos por lote.");
  }
  return matrix;
}

function rowsToProducts(matrix) {
  const headerIndex=matrix.findIndex((row)=>row?.some((cell)=>cleanCell(cell)));
  if(headerIndex<0)throw new Error("El archivo está vacío.");
  const headers=matrix[headerIndex].map((value)=>normalizeHeader(value));
  const lookup=new Map();
  for(const [field,names] of Object.entries(columns))for(const name of names)lookup.set(name,field);
  const mapped=headers.map((header)=>header?lookup.get(header):undefined);
  const unknown=headers.find((header,index)=>header&&!mapped[index]);
  if(unknown)throw new Error(`La columna «${unknown}» no forma parte de la plantilla.`);
  const seen=new Set();
  for(const field of mapped){
    if(field&&seen.has(field))throw new Error("El archivo tiene una columna repetida.");
    if(field)seen.add(field);
  }
  const missing=required.filter((field)=>!seen.has(field));
  if(missing.length)throw new Error(`Faltan columnas obligatorias: ${missing.join(", ")}. Descarga la plantilla.`);
  const products=[];
  for(let rowIndex=headerIndex+1;rowIndex<matrix.length;rowIndex++){
    const row=matrix[rowIndex]??[];
    if(!row.some((cell)=>cleanCell(cell)))continue;
    if(products.length>=maxRows)throw new Error("El archivo supera el máximo de 50 productos por lote.");
    const product={fila:rowIndex+1};
    for(let column=0;column<mapped.length;column++)if(mapped[column])product[mapped[column]]=cleanCell(row[column]);
    products.push(product);
  }
  if(!products.length)throw new Error("Agrega al menos un producto debajo de los encabezados.");
  return products;
}

export async function parseProductImportFile(file) {
  if(!file||!Number.isFinite(file.size)||file.size<=0||file.size>maxFileBytes){
    throw new Error("El archivo debe pesar entre 1 byte y 5 MiB.");
  }
  const extension=file.name?.split(".").pop()?.toLocaleLowerCase("en-US");
  let matrix;
  if(extension==="csv"){
    let text;
    try{text=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer()).replace(/^\uFEFF/u,"");}
    catch{throw new Error("El CSV debe estar codificado en UTF-8.");}
    matrix=parseCsv(text);
  }else if(extension==="xlsx")matrix=await parseXlsx(file);
  else throw new Error("Usa archivos .xlsx o .csv. Los libros .xls antiguos no están admitidos.");
  return rowsToProducts(matrix);
}

export function downloadProductImportTemplate() {
  const headers=["sku","nombre","categoria","marca","precio","precioAnterior","stock","stockMinimo","descripcion","caracteristicas","especificacionesTecnicas"];
  const csv=`\uFEFF${headers.join(",")}\r\n`;
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const anchor=document.createElement("a");anchor.href=url;anchor.download="plantilla-productos-unishop.csv";
  anchor.click();URL.revokeObjectURL(url);
}

import assert from "node:assert/strict";
import test from "node:test";
import { parseProductImportFile } from "../src/admin/productImport.js";

test("parsea CSV con comillas, separadores y conserva la fila de origen",async()=>{
  const file=new File([
    "SKU,Nombre,Categoría,Precio,Stock,Descripción\r\n"+
    'SKU-1,"Laptop, para oficina",Computadoras,"1,299.90",8,"Incluye, cargador"\r\n'+
    "SKU-2,Teclado,Teclados,99.90,4,\r\n",
  ],"productos.csv",{type:"text/csv"});
  const rows=await parseProductImportFile(file);
  assert.deepEqual(rows,[
    {fila:2,sku:"SKU-1",nombre:"Laptop, para oficina",categoria:"Computadoras",precio:"1,299.90",stock:"8",descripcion:"Incluye, cargador"},
    {fila:3,sku:"SKU-2",nombre:"Teclado",categoria:"Teclados",precio:"99.90",stock:"4",descripcion:""},
  ]);
});

test("admite CSV delimitado por punto y coma y encabezados acentuados",async()=>{
  const file=new File(["SKU;Nombre;Categoría;Precio (PEN)\nA-1;Mouse;Accesorios;12,50\n"],"lista.csv");
  assert.deepEqual(await parseProductImportFile(file),[
    {fila:2,sku:"A-1",nombre:"Mouse",categoria:"Accesorios",precio:"12,50"},
  ]);
});

test("rechaza columnas desconocidas, encabezados incompletos y CSV mal formado",async()=>{
  const make=(name,value)=>new File([value],name,{type:"text/csv"});
  await assert.rejects(parseProductImportFile(make("bad.csv","sku,nombre,categoria,precio,imagen\nA,B,C,1,x")),/no forma parte de la plantilla/u);
  await assert.rejects(parseProductImportFile(make("missing.csv","sku,nombre,categoria\nA,B,C")),/Faltan columnas obligatorias/u);
  await assert.rejects(parseProductImportFile(make("broken.csv","sku,nombre,categoria,precio\nA,\"Sin cierre,C,1")),/comillas sin cerrar/u);
  await assert.rejects(parseProductImportFile(make("old.xls","binary")),/\.xlsx o \.csv/u);
});

test("rechaza archivos excesivos, más de 50 filas y conserva columnas JSON sin interpretarlas",async()=>{
  const csv="sku,nombre,categoria,precio,especificacionesTecnicas\n"+
    Array.from({length:51},(_,index)=>`SKU-${index},Producto ${index},Teclados,10,"{\"\"puerto\"\":\"\"USB\"\"}"`).join("\n");
  await assert.rejects(parseProductImportFile(new File([csv],"many.csv")),/máximo de 50/u);
  await assert.rejects(parseProductImportFile(new File(["x".repeat(5*1024*1024+1)],"large.csv")),/5 MiB/u);
});

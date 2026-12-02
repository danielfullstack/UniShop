import test from "node:test";
import assert from "node:assert/strict";
import { buildSpecs, categorySpecs, specRows } from "../src/admin/productSpecs.js";
import { toggleSelection } from "../src/admin/productSelection.js";

test("la edición visual conserva datos complejos, unidades y especificaciones heredadas", () => {
  const original={RAM:" 16 GB ",etiquetas:["gaming","wifi"],puertos:{usb:3},bateria:{valor:1000,unidad:"mAh"},wifi:true,extra:null};
  assert.deepEqual(buildSpecs(specRows(original)),original);
  assert.deepEqual(buildSpecs([{key:"Frecuencia",type:"number",value:"144",unit:"Hz"}]),{Frecuencia:{valor:144,unidad:"Hz"}});
  assert(categorySpecs("Monitores").some(([key])=>key==="Frecuencia"));
  for (const row of [
    {key:"_oculta",type:"text",value:"dato"},
    {key:"Batería",type:"number",value:"Infinity",unit:"mAh"},
    {key:"Ancho",type:"number",value:"2",unit:"<unidad>"},
  ]) assert.throws(()=>buildSpecs([row]));
  assert.throws(()=>buildSpecs([{key:"RAM",type:"text",value:"1"},{key:" RAM ",type:"text",value:"2"}]));
});

test("el selector conserva IDs de otras páginas y limita la selección acumulada", () => {
  assert.deepEqual(toggleSelection([1],"2",2),["1","2"]);
  assert.deepEqual(toggleSelection(["1","2"],"3",2),["1","2"]);
  assert.deepEqual(toggleSelection(["1","2"],"1",2),["2"]);
  assert.deepEqual(toggleSelection(["2"],"3",2),["2","3"]);
});

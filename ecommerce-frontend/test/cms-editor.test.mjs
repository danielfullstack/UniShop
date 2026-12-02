import assert from "node:assert/strict";
import test from "node:test";
import { bannerStatus, limaInput, moveBanner } from "../src/admin/cmsEditor.js";
import { createAdminApi } from "../src/services/api/admin.js";
import { createApiClient } from "../src/services/api/client.js";

test("el orden de banners conserva los identificadores como cadenas", () => {
  const rows = [{ id: "9007199254740993" }, { id: "2" }, { id: "3" }];
  assert.deepEqual(moveBanner(rows, 0, 1), ["2", "9007199254740993", "3"]);
  assert.deepEqual(moveBanner(rows, 0, -1), ["9007199254740993", "2", "3"]);
  assert.equal(rows[0].id, "9007199254740993");
});

test("la vigencia usa Lima e intervalo de fin excluido", () => {
  const item = { habilitado: true, inicio: "2027-01-02T14:00:00Z", fin: "2027-01-02T15:00:00Z" };
  assert.equal(limaInput(item.inicio), "2027-01-02T09:00");
  assert.equal(bannerStatus(item, Date.parse(item.inicio) - 1), "Programado");
  assert.equal(bannerStatus(item, Date.parse(item.inicio)), "Activo en borrador");
  assert.equal(bannerStatus(item, Date.parse(item.fin)), "Vencido");
  assert.equal(bannerStatus({ ...item, habilitado: false }), "Desactivado");
});

test("las mutaciones envían If-Match con versión exacta y token de Firebase", async () => {
  const calls = [];
  const transport = createApiClient("http://127.0.0.1:3000/api/v1", async (url, options) => {
    calls.push([url,options]);
    return new Response(JSON.stringify({ data: {} }), { status: 200 });
  });
  const admin = createAdminApi({ getIdToken: async () => "demo" },transport);
  await admin.cmsOrder("1","9007199254740993",{ tipo:"CARRUSEL",ids:["2","3"] });
  assert.equal(calls[0][0],"http://127.0.0.1:3000/api/v1/admin/cms/borradores/1/orden");
  assert.equal(calls[0][1].headers["If-Match"],'"9007199254740993"');
  assert.equal(calls[0][1].headers.Authorization,"Bearer demo");
});

test("publicar exige la versión del borrador y de la portada; recuperar crea otro borrador", async () => {
  const awaiting = [];
  const api = createAdminApi({}, async (path, options) => { awaiting.push({ path, ...options }); });
  await api.cmsPublish("9", "14", "3");
  await api.cmsRestore("5");
  assert.deepEqual(awaiting.map(({path, method, body, ifMatch}) => ({path, method, body, ifMatch})), [
    {path:"/admin/cms/borradores/9/publicar",method:"POST",body:{versionPortada:"3"},ifMatch:"14"},
    {path:"/admin/cms/historial/5/recuperar",method:"POST",body:undefined,ifMatch:undefined},
  ]);
});

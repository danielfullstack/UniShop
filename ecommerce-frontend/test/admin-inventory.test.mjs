import assert from "node:assert/strict";
import test from "node:test";
import { createAdminApi } from "../src/services/api/admin.js";

test("inventory reads request pagination and reuse the authenticated admin client", async () => {
  const user = {};
  const signal = new AbortController().signal;
  const query = new URLSearchParams({ pagina: 2, disponibilidad: "AGOTADO" });
  const calls = [];
  const api = createAdminApi(user, async (...args) => calls.push(args));
  await api.inventory(query, signal);
  await api.inventorySummary(signal);
  await api.movements(8, query, signal);
  await api.stockAlerts(query, signal);
  assert.deepEqual(calls, [
    ["/admin/inventario", { user, query, signal, includeMeta: true }],
    ["/admin/inventario/indicadores", { user, signal }],
    ["/admin/inventario/productos/8/movimientos", { user, query, signal, includeMeta: true }],
    ["/admin/inventario/alertas", { user, query, signal, includeMeta: true }],
  ]);
});

test("inventory submits an absolute count of zero and preserves its version", async () => {
  const user = {};
  const body = { tipo: "AJUSTE", cantidad: 0, motivo: "Conteo físico", version: "42" };
  const api = createAdminApi(user, async (...args) => args);
  assert.deepEqual(await api.recordMovement(8, body), [
    "/admin/inventario/productos/8/movimientos", { user, method: "POST", body },
  ]);
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateOrderTotal,
  createSupportToken,
  dailyReport,
  defaultState,
  markItemStatus,
  markOrderPaid,
  mergeState,
  reportToCsv
} from "../www/core.js";

function sampleOrder() {
  return {
    id: "ORD-1",
    table: "Mesa 3",
    createdAt: "2026-08-30T17:00:00.000Z",
    updatedAt: "2026-08-30T17:00:00.000Z",
    status: "pending",
    items: [
      { id: "ITEM-1", name: "Margarita", size: "Mediana", qty: 2, unitPrice: 30000, status: "pending" }
    ]
  };
}

test("calcula correctamente el total del pedido", () => {
  assert.equal(calculateOrderTotal(sampleOrder()), 60000);
});

test("Pizza salió guarda la hora una sola vez", () => {
  const first = markItemStatus(sampleOrder(), "ITEM-1", "out", "2026-08-30T17:05:00.000Z");
  const second = markItemStatus(first, "ITEM-1", "out", "2026-08-30T17:06:00.000Z");
  assert.equal(first.items[0].outAt, "2026-08-30T17:05:00.000Z");
  assert.equal(second.items[0].outAt, "2026-08-30T17:05:00.000Z");
  assert.equal(second.status, "out");
});

test("el cierre diferencia efectivo y venta total", () => {
  const state = defaultState("2026-08-30T17:00:00.000Z");
  const cash = markOrderPaid(markItemStatus(sampleOrder(), "ITEM-1", "out", "2026-08-30T17:05:00.000Z"), "cash", "2026-08-30T18:00:00.000Z");
  const card = { ...markOrderPaid(sampleOrder(), "card", "2026-08-30T19:00:00.000Z"), id: "ORD-2" };
  state.orders = [cash, card];
  const report = dailyReport(state, "2026-08-30");
  assert.equal(report.grossTotal, 120000);
  assert.equal(report.cashExpected, 60000);
  assert.equal(report.productionCount, 2);
  assert.equal(report.products[0].qty, 4);
});

test("genera tokens de soporte reconocibles", () => {
  const token = createSupportToken({ issue: "No carga cocina" }, "2026-08-30T20:15:00.000Z");
  assert.match(token, /^PF-202608302015-[0-9A-F]{6}$/);
});

test("la sincronización conserva pedidos de dos dispositivos", () => {
  const local = defaultState("2026-08-30T20:00:00.000Z");
  const remote = defaultState("2026-08-30T20:01:00.000Z");
  local.orders = [{ ...sampleOrder(), id: "LOCAL" }];
  remote.orders = [{ ...sampleOrder(), id: "REMOTE" }];
  const merged = mergeState(local, remote);
  assert.deepEqual(new Set(merged.orders.map((order) => order.id)), new Set(["LOCAL", "REMOTE"]));
});

test("exporta el cierre a CSV", () => {
  const csv = reportToCsv(dailyReport(defaultState(), "2026-08-30"));
  assert.match(csv, /CIERRE DIARIO/);
  assert.match(csv, /Efectivo esperado/);
});

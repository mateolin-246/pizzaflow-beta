export const ORDER_ITEM_STATUSES = ["pending", "preparing", "out", "delivered"];
export const PAYMENT_METHODS = ["cash", "transfer", "card"];

const PRODUCT_SEED = [
  {
    id: "pizza-margarita",
    name: "Margarita",
    description: "Salsa de tomate, mozzarella y albahaca.",
    category: "Clásicas",
    image: "assets/pizza-margarita.svg",
    active: true,
    sizes: [
      { name: "Personal", price: 18000 },
      { name: "Mediana", price: 30000 },
      { name: "Familiar", price: 44000 }
    ],
    updatedAt: "2026-08-30T00:00:00.000Z"
  },
  {
    id: "pizza-pepperoni",
    name: "Pepperoni",
    description: "Mozzarella abundante y pepperoni crocante.",
    category: "Clásicas",
    image: "assets/pizza-pepperoni.svg",
    active: true,
    sizes: [
      { name: "Personal", price: 20000 },
      { name: "Mediana", price: 34000 },
      { name: "Familiar", price: 48000 }
    ],
    updatedAt: "2026-08-30T00:00:00.000Z"
  },
  {
    id: "pizza-hawaiana",
    name: "Hawaiana",
    description: "Jamón, piña dorada y mozzarella.",
    category: "Favoritas",
    image: "assets/pizza-hawaiana.svg",
    active: true,
    sizes: [
      { name: "Personal", price: 20000 },
      { name: "Mediana", price: 35000 },
      { name: "Familiar", price: 50000 }
    ],
    updatedAt: "2026-08-30T00:00:00.000Z"
  },
  {
    id: "pizza-carnes",
    name: "Carnes",
    description: "Pepperoni, tocineta, jamón y carne molida.",
    category: "Especiales",
    image: "assets/pizza-carnes.svg",
    active: true,
    sizes: [
      { name: "Personal", price: 23000 },
      { name: "Mediana", price: 39000 },
      { name: "Familiar", price: 56000 }
    ],
    updatedAt: "2026-08-30T00:00:00.000Z"
  },
  {
    id: "pizza-pollo",
    name: "Pollo y champiñones",
    description: "Pollo sazonado, champiñones y queso.",
    category: "Especiales",
    image: "assets/pizza-pollo.svg",
    active: true,
    sizes: [
      { name: "Personal", price: 22000 },
      { name: "Mediana", price: 38000 },
      { name: "Familiar", price: 54000 }
    ],
    updatedAt: "2026-08-30T00:00:00.000Z"
  },
  {
    id: "pizza-vegetariana",
    name: "Vegetariana",
    description: "Pimentón, cebolla, champiñones y aceitunas.",
    category: "Especiales",
    image: "assets/pizza-vegetariana.svg",
    active: true,
    sizes: [
      { name: "Personal", price: 21000 },
      { name: "Mediana", price: 36000 },
      { name: "Familiar", price: 52000 }
    ],
    updatedAt: "2026-08-30T00:00:00.000Z"
  }
];

export function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function makeId(prefix = "ID") {
  const random = globalThis.crypto?.randomUUID?.().replaceAll("-", "").slice(0, 12)
    ?? Math.random().toString(16).slice(2, 14);
  return `${prefix}-${random}`;
}

export function currency(value) {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

export function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function defaultState(now = new Date().toISOString()) {
  return {
    schemaVersion: 1,
    meta: { updatedAt: now, deviceId: makeId("DEV") },
    settings: {
      businessName: "PizzaFlow Pizzería",
      tableCount: 12,
      adminPin: "1234"
    },
    products: clone(PRODUCT_SEED),
    orders: [],
    closures: [],
    supportReports: [],
    audit: []
  };
}

export function normalizeState(input) {
  const seed = defaultState();
  if (!input || typeof input !== "object") return seed;
  return {
    ...seed,
    ...input,
    meta: { ...seed.meta, ...(input.meta || {}) },
    settings: { ...seed.settings, ...(input.settings || {}) },
    products: Array.isArray(input.products) ? input.products : seed.products,
    orders: Array.isArray(input.orders) ? input.orders : [],
    closures: Array.isArray(input.closures) ? input.closures : [],
    supportReports: Array.isArray(input.supportReports) ? input.supportReports : [],
    audit: Array.isArray(input.audit) ? input.audit : []
  };
}

export function calculateOrderTotal(order) {
  return (order?.items || []).reduce((sum, item) => sum + (Number(item.unitPrice) || 0) * (Number(item.qty) || 0), 0);
}

export function deriveOrderStatus(items = []) {
  if (!items.length) return "pending";
  if (items.every((item) => item.status === "delivered")) return "delivered";
  if (items.some((item) => item.status === "out")) return "out";
  if (items.some((item) => item.status === "preparing")) return "preparing";
  return "pending";
}

export function markItemStatus(order, itemId, status, now = new Date().toISOString()) {
  if (!ORDER_ITEM_STATUSES.includes(status)) throw new Error("Estado de cocina inválido");
  const next = clone(order);
  const item = next.items.find((candidate) => candidate.id === itemId);
  if (!item) throw new Error("La pizza del pedido no existe");
  item.status = status;
  if (status === "out" && !item.outAt) item.outAt = now;
  if (status === "delivered" && !item.deliveredAt) item.deliveredAt = now;
  item.updatedAt = now;
  next.status = deriveOrderStatus(next.items);
  next.updatedAt = now;
  next.total = calculateOrderTotal(next);
  return next;
}

export function markOrderPaid(order, paymentMethod, now = new Date().toISOString()) {
  if (!PAYMENT_METHODS.includes(paymentMethod)) throw new Error("Método de pago inválido");
  return {
    ...clone(order),
    paymentMethod,
    paidAt: now,
    total: calculateOrderTotal(order),
    updatedAt: now
  };
}

export function dailyReport(state, dateKey = localDateKey()) {
  const orders = (state.orders || []).filter((order) => order.paidAt && localDateKey(new Date(order.paidAt)) === dateKey);
  const paymentTotals = { cash: 0, transfer: 0, card: 0 };
  const productMap = new Map();
  for (const order of orders) {
    const total = calculateOrderTotal(order);
    if (paymentTotals[order.paymentMethod] !== undefined) paymentTotals[order.paymentMethod] += total;
    for (const item of order.items || []) {
      const key = `${item.name} · ${item.size}`;
      const current = productMap.get(key) || { name: item.name, size: item.size, qty: 0, total: 0 };
      current.qty += Number(item.qty) || 0;
      current.total += (Number(item.unitPrice) || 0) * (Number(item.qty) || 0);
      productMap.set(key, current);
    }
  }
  const productionCount = (state.orders || []).flatMap((order) => order.items || [])
    .filter((item) => item.outAt && localDateKey(new Date(item.outAt)) === dateKey)
    .reduce((sum, item) => sum + (Number(item.qty) || 0), 0);
  return {
    dateKey,
    orderCount: orders.length,
    grossTotal: Object.values(paymentTotals).reduce((sum, value) => sum + value, 0),
    cashExpected: paymentTotals.cash,
    paymentTotals,
    products: [...productMap.values()].sort((a, b) => b.qty - a.qty),
    productionCount
  };
}

function hashText(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
}

export function createSupportToken(payload, now = new Date().toISOString()) {
  const compactDate = now.replaceAll(/[-:TZ.]/g, "").slice(0, 12);
  return `PF-${compactDate}-${hashText(JSON.stringify(payload)).slice(0, 6)}`;
}

function mergeById(left = [], right = []) {
  const merged = new Map();
  for (const record of [...left, ...right]) {
    if (!record?.id) continue;
    const current = merged.get(record.id);
    const recordTime = Date.parse(record.updatedAt || record.createdAt || 0) || 0;
    const currentTime = Date.parse(current?.updatedAt || current?.createdAt || 0) || 0;
    if (!current || recordTime >= currentTime) merged.set(record.id, clone(record));
  }
  return [...merged.values()];
}

export function mergeState(localInput, remoteInput) {
  const local = normalizeState(localInput);
  const remote = normalizeState(remoteInput);
  const remoteIsNewer = Date.parse(remote.meta.updatedAt || 0) > Date.parse(local.meta.updatedAt || 0);
  return normalizeState({
    ...(remoteIsNewer ? local : remote),
    ...(remoteIsNewer ? remote : local),
    meta: {
      ...local.meta,
      updatedAt: new Date(Math.max(Date.parse(local.meta.updatedAt || 0), Date.parse(remote.meta.updatedAt || 0))).toISOString()
    },
    settings: remoteIsNewer ? { ...local.settings, ...remote.settings } : { ...remote.settings, ...local.settings },
    products: mergeById(local.products, remote.products),
    orders: mergeById(local.orders, remote.orders),
    closures: mergeById(local.closures, remote.closures),
    supportReports: mergeById(local.supportReports, remote.supportReports),
    audit: mergeById(local.audit, remote.audit).slice(-80)
  });
}

export function reportToCsv(report) {
  const escape = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const rows = [
    ["CIERRE DIARIO", report.dateKey],
    ["Pedidos pagados", report.orderCount],
    ["Pizzas salidas", report.productionCount],
    ["Venta total", report.grossTotal],
    ["Efectivo esperado", report.cashExpected],
    ["Transferencias", report.paymentTotals.transfer],
    ["Tarjetas", report.paymentTotals.card],
    [],
    ["Producto", "Tamaño", "Cantidad", "Total"],
    ...report.products.map((product) => [product.name, product.size, product.qty, product.total])
  ];
  return rows.map((row) => row.map(escape).join(",")).join("\n");
}

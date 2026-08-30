import {
  calculateOrderTotal,
  createSupportToken,
  currency,
  dailyReport,
  defaultState,
  localDateKey,
  makeId,
  markItemStatus,
  markOrderPaid,
  normalizeState,
  reportToCsv
} from "./core.js";
import { getSyncConfig, pullCloud, pushCloud, setSyncConfig } from "./sync.js";

const STORAGE_KEY = "pizzaflow.state.v1";
const ROLE_KEY = "pizzaflow.role.v1";
const app = document.querySelector("#app");

let state = loadState();
let syncTimer;
let toastTimer;
let ui = {
  role: sessionStorage.getItem(ROLE_KEY) || null,
  tab: "menu",
  adminTab: "summary",
  adminAuthorized: false,
  search: "",
  table: "1",
  modal: null,
  cart: [],
  syncStatus: getSyncConfig().enabled ? "Conectando" : "Este equipo",
  toast: ""
};

function loadState() {
  try {
    return normalizeState(JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"));
  } catch {
    return defaultState();
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeImage(value) {
  const source = String(value || "assets/app-icon.svg");
  if (source.startsWith("assets/") || source.startsWith("data:image/")) return escapeHtml(source);
  return "assets/app-icon.svg";
}

function formatTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

function formatDateTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("es-CO", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function statusLabel(status) {
  return {
    pending: "Pendiente",
    preparing: "Preparando",
    out: "Salió",
    delivered: "Entregada",
    paid: "Pagado"
  }[status] || status;
}

function roleLabel(role) {
  return { waiter: "Mesero", kitchen: "Cocina", admin: "Administración" }[role] || "Inicio";
}

function touchState(mutator, auditAction) {
  mutator(state);
  const now = new Date().toISOString();
  state.meta.updatedAt = now;
  if (auditAction) {
    state.audit.push({ id: makeId("AUD"), action: auditAction, createdAt: now, updatedAt: now });
    state.audit = state.audit.slice(-80);
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  scheduleCloudPush();
}

function scheduleCloudPush() {
  clearTimeout(syncTimer);
  if (!getSyncConfig().enabled) {
    ui.syncStatus = "Este equipo";
    return;
  }
  ui.syncStatus = "Guardando";
  syncTimer = setTimeout(async () => {
    try {
      await pushCloud(state);
      ui.syncStatus = "Sincronizado";
    } catch (error) {
      ui.syncStatus = "Sin conexión";
      console.error(error);
    }
    render();
  }, 700);
}

async function syncNow(showSuccess = false) {
  const config = getSyncConfig();
  if (!config.enabled) {
    ui.syncStatus = "Este equipo";
    if (showSuccess) showToast("La app está guardando en este equipo");
    render();
    return;
  }
  ui.syncStatus = "Conectando";
  render();
  try {
    const result = await pullCloud(state, config);
    state = normalizeState(result.state);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    ui.syncStatus = "Sincronizado";
    if (showSuccess) showToast("Datos sincronizados");
  } catch (error) {
    ui.syncStatus = "Sin conexión";
    if (showSuccess) showToast(error.message);
  }
  render();
}

function showToast(message) {
  clearTimeout(toastTimer);
  ui.toast = message;
  render();
  toastTimer = setTimeout(() => {
    ui.toast = "";
    render();
  }, 2600);
}

function topbar() {
  const synced = ui.syncStatus === "Sincronizado";
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <button class="icon-btn" data-action="go-home" aria-label="Volver al inicio">←</button>
        <div class="brand-mini">
          <img src="assets/app-icon.svg" alt="" />
          <div><strong>${escapeHtml(state.settings.businessName)}</strong><span>${roleLabel(ui.role)}</span></div>
        </div>
        <div class="topbar-actions">
          <button class="sync-pill" data-action="sync-now"><span class="sync-dot ${synced ? "synced" : ""}"></span>${escapeHtml(ui.syncStatus)}</button>
        </div>
      </div>
    </header>`;
}

function bottomNav(items, current) {
  return `<nav class="bottom-nav" aria-label="Navegación principal">${items.map((item) => `
    <button class="nav-btn ${current === item.id ? "active" : ""}" data-action="set-tab" data-tab="${item.id}">
      <span>${item.icon}</span>${item.label}
    </button>`).join("")}</nav>`;
}

function homeView() {
  return `<div class="app-shell">
    <section class="hero">
      <div class="hero-brand">
        <img src="assets/app-icon.svg" alt="PizzaFlow" />
        <h1>PizzaFlow</h1>
        <p>Pedidos claros, cocina al día y cierre de caja en minutos.</p>
      </div>
      <div class="role-grid">
        ${roleCard("waiter", "🧑‍🍳", "Mesero", "Tomar pedidos y cobrar")}
        ${roleCard("kitchen", "🔥", "Cocina", "Preparar y marcar salidas")}
        ${roleCard("admin", "📊", "Administración", "Menú, precios y cierre")}
      </div>
    </section>
    ${ui.toast ? `<div class="toast">${escapeHtml(ui.toast)}</div>` : ""}
  </div>`;
}

function roleCard(role, icon, title, detail) {
  return `<button class="role-card" data-action="choose-role" data-role="${role}">
    <span class="role-icon">${icon}</span><span><strong>${title}</strong><small>${detail}</small></span><span>›</span>
  </button>`;
}

function waiterView() {
  const content = ui.tab === "orders" ? waiterOrders() : waiterMenu();
  const cartQty = ui.cart.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = ui.cart.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  return `<div class="app-shell">
    ${topbar()}
    <section class="screen with-header">${content}</section>
    ${ui.tab === "menu" && cartQty ? `<button class="cart-bar" data-action="open-cart">
      <span class="cart-count">${cartQty}</span><span><strong>Ver pedido</strong><small>Mesa ${escapeHtml(ui.table)}</small></span>
      <span class="cart-total"><small>Total</small><strong>${currency(cartTotal)}</strong></span>
    </button>` : ""}
    ${bottomNav([{ id: "menu", icon: "🍕", label: "Carta" }, { id: "orders", icon: "🧾", label: "Pedidos" }], ui.tab)}
    ${supportButton()}${modalView()}${toastView()}
  </div>`;
}

function waiterMenu() {
  const search = ui.search.trim().toLocaleLowerCase("es");
  const products = state.products.filter((product) => product.active && (!search || `${product.name} ${product.description} ${product.category}`.toLocaleLowerCase("es").includes(search)));
  return `
    <div class="section-heading"><div><span class="eyebrow">Nuevo pedido</span><h1>¿Qué van a pedir?</h1><p>Toca una pizza para elegir tamaño y cantidad.</p></div></div>
    <div class="toolbar">
      <label class="field-label">Mesa
        <select class="select" data-input="table">${Array.from({ length: Number(state.settings.tableCount) || 12 }, (_, index) => `<option value="${index + 1}" ${String(index + 1) === ui.table ? "selected" : ""}>Mesa ${index + 1}</option>`).join("")}<option value="Domicilio" ${ui.table === "Domicilio" ? "selected" : ""}>Domicilio</option></select>
      </label>
      <label class="search-field"><span>⌕</span><input class="field" data-input="search" value="${escapeHtml(ui.search)}" placeholder="Buscar pizza…" /></label>
    </div>
    <div class="product-grid">${products.map(productCard).join("")}</div>
    ${!products.length ? `<div class="empty">No encontramos pizzas con esa búsqueda.</div>` : ""}`;
}

function productCard(product, admin = false) {
  const minimum = Math.min(...product.sizes.map((size) => Number(size.price) || 0));
  return `<article class="product-card ${product.active ? "" : "inactive"}">
    <div class="product-image-wrap"><img class="product-image" src="${safeImage(product.image)}" alt="Pizza ${escapeHtml(product.name)}" /><span class="product-badge">${escapeHtml(product.category)}</span></div>
    <div class="product-body"><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.description)}</p><div class="product-price">Desde ${currency(minimum)}</div>
    ${admin ? `<button class="btn secondary small full" data-action="edit-product" data-id="${product.id}">Editar</button>` : `<button class="btn small full" data-action="open-product" data-id="${product.id}">Agregar</button>`}
    </div>
  </article>`;
}

function waiterOrders() {
  const orders = [...state.orders].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 40);
  return `<div class="section-heading"><div><span class="eyebrow">Servicio</span><h1>Pedidos</h1><p>Estado de cocina y cobros pendientes.</p></div></div>
    <div class="order-list">${orders.map((order) => orderCard(order, true)).join("")}</div>
    ${!orders.length ? `<div class="empty">Todavía no hay pedidos. Ve a Carta para crear el primero.</div>` : ""}`;
}

function orderCard(order, waiter = false) {
  const paid = Boolean(order.paidAt);
  return `<article class="order-card">
    <div class="order-head"><div><h3>Mesa ${escapeHtml(order.table)} · #${escapeHtml(order.number)}</h3><p>${formatDateTime(order.createdAt)} · ${order.items.length} pizza${order.items.length === 1 ? "" : "s"}</p></div><span class="status ${paid ? "paid" : order.status}">${paid ? "Pagado" : statusLabel(order.status)}</span></div>
    <div class="order-items">${order.items.map((item) => `<div class="order-line"><img src="${safeImage(item.image)}" alt="" /><span><strong>${escapeHtml(item.name)} · ${escapeHtml(item.size)}</strong><small>${item.outAt ? `Salió ${formatTime(item.outAt)}` : statusLabel(item.status)}</small></span><span class="status ${item.status}">${statusLabel(item.status)}</span></div>`).join("")}</div>
    <div class="row-between"><strong>${currency(calculateOrderTotal(order))}</strong>${waiter && !paid ? `<button class="btn small success" data-action="open-payment" data-id="${order.id}">Cobrar</button>` : paid ? `<small>${paymentLabel(order.paymentMethod)} · ${formatTime(order.paidAt)}</small>` : ""}</div>
  </article>`;
}

function paymentLabel(method) {
  return { cash: "Efectivo", transfer: "Transferencia", card: "Tarjeta" }[method] || "Sin cobrar";
}

function kitchenView() {
  const orders = [...state.orders]
    .filter((order) => order.items.some((item) => item.status !== "delivered"))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const readyCount = orders.flatMap((order) => order.items).filter((item) => item.status === "out").length;
  return `<div class="app-shell">
    ${topbar()}
    <section class="screen with-header">
      <div class="section-heading"><div><span class="eyebrow">Producción en vivo</span><h1>Cocina</h1><p>${orders.length} pedidos activos · ${readyCount} pizzas listas</p></div></div>
      <div class="kitchen-list">${orders.map(kitchenOrder).join("")}</div>
      ${!orders.length ? `<div class="empty">Todo al día. Los nuevos pedidos aparecerán aquí.</div>` : ""}
    </section>
    ${bottomNav([{ id: "kitchen", icon: "🔥", label: "Producción" }], "kitchen")}
    ${supportButton()}${modalView()}${toastView()}
  </div>`;
}

function kitchenOrder(order) {
  return `<article class="order-card"><div class="order-head"><div><h3>Mesa ${escapeHtml(order.table)} · #${escapeHtml(order.number)}</h3><p>Pedido ${formatTime(order.createdAt)}</p></div><span class="status ${order.status}">${statusLabel(order.status)}</span></div>
    ${order.items.filter((item) => item.status !== "delivered").map((item) => {
      const next = { pending: ["preparing", "Empezar preparación", "warning"], preparing: ["out", "Pizza salió", "success"], out: ["delivered", "Marcar entregada", "secondary"] }[item.status];
      return `<section class="kitchen-item"><div class="kitchen-item-main"><img src="${safeImage(item.image)}" alt="" /><div><h4>${escapeHtml(item.name)} · ${escapeHtml(item.size)}</h4><p>${escapeHtml(item.notes || "Sin indicaciones especiales")}</p><span class="status ${item.status}">${statusLabel(item.status)}</span></div></div>
        ${item.outAt ? `<div class="time-stamp">✓ Salió exactamente a las ${formatTime(item.outAt)}</div>` : ""}
        <button class="btn ${next[2]} kitchen-action" data-action="kitchen-status" data-order="${order.id}" data-item="${item.id}" data-status="${next[0]}">${next[1]}</button></section>`;
    }).join("")}</article>`;
}

function adminView() {
  if (!ui.adminAuthorized) return adminLoginView();
  const content = {
    summary: adminSummary,
    products: adminProducts,
    close: adminClose,
    settings: adminSettings
  }[ui.adminTab]?.() || adminSummary();
  return `<div class="app-shell theme-light">
    ${topbar()}<section class="screen with-header">${content}</section>
    ${bottomNav([
      { id: "summary", icon: "▥", label: "Resumen" },
      { id: "products", icon: "🍕", label: "Menú" },
      { id: "close", icon: "✓", label: "Cierre" },
      { id: "settings", icon: "⚙", label: "Ajustes" }
    ], ui.adminTab)}
    ${supportButton()}${modalView()}${toastView()}
  </div>`;
}

function adminLoginView() {
  return `<div class="app-shell theme-light">${topbar()}<section class="screen with-header"><div class="section-heading"><div><span class="eyebrow">Acceso protegido</span><h1>Administración</h1><p>Ingresa el PIN para cambiar precios y revisar caja.</p></div></div>
    <form class="panel form-grid" data-form="admin-login"><label class="field-label">PIN de administración<input class="field" name="pin" inputmode="numeric" type="password" maxlength="12" required autofocus /></label><button class="btn full" type="submit">Entrar</button><small>PIN inicial de la beta: 1234</small></form></section>${toastView()}</div>`;
}

function adminSummary() {
  const report = dailyReport(state);
  const active = state.orders.filter((order) => !order.paidAt).length;
  return `<div class="section-heading"><div><span class="eyebrow">Hoy · ${report.dateKey}</span><h1>Resumen</h1><p>Una vista rápida del turno actual.</p></div></div>
    <div class="metric-grid"><div class="metric accent"><span>Venta cobrada</span><strong>${currency(report.grossTotal)}</strong></div><div class="metric"><span>Efectivo esperado</span><strong>${currency(report.cashExpected)}</strong></div><div class="metric"><span>Pizzas salidas</span><strong>${report.productionCount}</strong></div><div class="metric"><span>Pedidos por cobrar</span><strong>${active}</strong></div></div>
    <section class="panel"><h3>Medios de pago</h3>${reportLine("Efectivo", currency(report.paymentTotals.cash))}${reportLine("Transferencias", currency(report.paymentTotals.transfer))}${reportLine("Tarjetas", currency(report.paymentTotals.card))}</section>
    <section class="panel"><h3>Más vendidas</h3>${report.products.slice(0, 5).map((product) => reportLine(`${product.name} · ${product.size}`, `${product.qty} · ${currency(product.total)}`)).join("") || `<p class="empty">Aún no hay ventas cobradas hoy.</p>`}</section>`;
}

function reportLine(name, value) {
  return `<div class="report-row"><span>${escapeHtml(name)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function adminProducts() {
  return `<div class="section-heading"><div><span class="eyebrow">Carta editable</span><h1>Menú y precios</h1><p>Los cambios se reflejan de inmediato en la vista del mesero.</p></div><button class="btn small" data-action="new-product">+ Pizza</button></div>
    <div class="product-grid">${state.products.map((product) => productCard(product, true)).join("")}</div>`;
}

function adminClose() {
  const report = dailyReport(state);
  const closed = state.closures.find((closure) => closure.dateKey === report.dateKey);
  return `<div class="section-heading"><div><span class="eyebrow">Cierre diario</span><h1>Cuadre de caja</h1><p>Cuenta el dinero y compáralo con el efectivo esperado.</p></div></div>
    <div class="metric-grid"><div class="metric accent"><span>Total vendido</span><strong>${currency(report.grossTotal)}</strong></div><div class="metric"><span>Efectivo en caja</span><strong>${currency(report.cashExpected)}</strong></div><div class="metric"><span>Pedidos pagados</span><strong>${report.orderCount}</strong></div><div class="metric"><span>Pizzas salidas</span><strong>${report.productionCount}</strong></div></div>
    <section class="panel"><h3>Detalle de ventas</h3>${report.products.map((product) => reportLine(`${product.name} · ${product.size} × ${product.qty}`, currency(product.total))).join("") || `<div class="empty">No hay ventas cobradas para cerrar.</div>`}</section>
    <section class="panel form-grid"><button class="btn secondary full" data-action="export-report">Descargar reporte CSV</button><button class="btn full ${closed ? "success" : ""}" data-action="close-day" ${!report.orderCount ? "disabled" : ""}>${closed ? `Cierre guardado · ${formatTime(closed.createdAt)}` : "Guardar cierre del día"}</button></section>`;
}

function adminSettings() {
  const config = getSyncConfig();
  const reports = [...state.supportReports].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 5);
  return `<div class="section-heading"><div><span class="eyebrow">Configuración</span><h1>Ajustes</h1><p>Personaliza el negocio y conecta varios teléfonos.</p></div></div>
    <form class="panel form-grid" data-form="settings"><h3>Negocio</h3><label class="field-label">Nombre<input class="field" name="businessName" value="${escapeHtml(state.settings.businessName)}" required /></label><label class="field-label">Cantidad de mesas<input class="field" name="tableCount" type="number" min="1" max="99" value="${Number(state.settings.tableCount) || 12}" required /></label><label class="field-label">Cambiar PIN<input class="field" name="adminPin" type="password" value="${escapeHtml(state.settings.adminPin)}" required /></label><button class="btn full" type="submit">Guardar ajustes</button></form>
    <form class="panel form-grid" data-form="sync-settings"><h3>Sincronización entre equipos</h3><p>Opcional: usa un proyecto de Supabase para que meseros y cocina compartan los datos.</p><label class="check-row"><input type="checkbox" name="enabled" ${config.enabled ? "checked" : ""} /> Activar sincronización</label><label class="field-label">URL de Supabase<input class="field" name="url" type="url" value="${escapeHtml(config.url)}" placeholder="https://…supabase.co" /></label><label class="field-label">Clave pública anon<input class="field" name="anonKey" type="password" value="${escapeHtml(config.anonKey)}" /></label><label class="field-label">Código de este negocio<input class="field" name="storeId" value="${escapeHtml(config.storeId)}" /></label><button class="btn full" type="submit">Guardar y probar conexión</button><small>La beta también funciona sin nube, guardando todo en este teléfono.</small></form>
    <button class="btn secondary full" data-action="open-support">Reportar un problema</button>
    <section class="panel"><h3>Reportes recientes</h3>${reports.map((report) => `<div class="report-row"><span><strong>${escapeHtml(report.token)}</strong><br><small>${escapeHtml(report.message)}</small></span><small>${formatDateTime(report.createdAt)}</small></div>`).join("") || `<p class="empty">No hay problemas reportados.</p>`}</section>`;
}

function supportButton() {
  return `<button class="support-fab" data-action="open-support" aria-label="Reportar un problema">?</button>`;
}

function toastView() {
  return ui.toast ? `<div class="toast">${escapeHtml(ui.toast)}</div>` : "";
}

function modalView() {
  if (!ui.modal) return "";
  if (ui.modal.type === "product") return productModal();
  if (ui.modal.type === "cart") return cartModal();
  if (ui.modal.type === "payment") return paymentModal();
  if (ui.modal.type === "edit-product") return editProductModal();
  if (ui.modal.type === "support") return supportModal();
  return "";
}

function modalShell(content, labelledBy) {
  return `<div class="modal-backdrop" data-action="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="${labelledBy}">${content}</section></div>`;
}

function productModal() {
  const product = state.products.find((candidate) => candidate.id === ui.modal.productId);
  if (!product) return "";
  const size = product.sizes[ui.modal.sizeIndex];
  return modalShell(`<img class="modal-hero" src="${safeImage(product.image)}" alt="Pizza ${escapeHtml(product.name)}" /><div class="modal-content"><button class="close-modal" data-action="close-modal" aria-label="Cerrar">×</button><h2 id="product-title">${escapeHtml(product.name)}</h2><p>${escapeHtml(product.description)}</p><div class="size-grid">${product.sizes.map((option, index) => `<button class="size-btn ${index === ui.modal.sizeIndex ? "active" : ""}" data-action="select-size" data-index="${index}"><strong>${escapeHtml(option.name)}</strong>${currency(option.price)}</button>`).join("")}</div><label class="field-label">Indicaciones para cocina<input class="field" data-input="product-notes" value="${escapeHtml(ui.modal.notes || "")}" placeholder="Ej. sin cebolla" /></label><div class="qty-stepper"><button class="qty-btn" data-action="product-qty" data-delta="-1" aria-label="Restar">−</button><span class="qty-value">${ui.modal.qty}</span><button class="qty-btn" data-action="product-qty" data-delta="1" aria-label="Sumar">+</button></div><button class="btn full" data-action="add-to-cart">Agregar ${ui.modal.qty} · ${currency(size.price * ui.modal.qty)}</button></div>`, "product-title");
}

function cartModal() {
  const total = ui.cart.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  return modalShell(`<div class="modal-content"><button class="close-modal" data-action="close-modal">×</button><h2 id="cart-title">Pedido · Mesa ${escapeHtml(ui.table)}</h2><p>Revisa antes de enviarlo a cocina.</p><div class="cart-lines">${ui.cart.map((item) => `<div class="cart-line"><img src="${safeImage(item.image)}" alt="" /><div><h4>${escapeHtml(item.name)} · ${escapeHtml(item.size)}</h4><p>${currency(item.unitPrice)}${item.notes ? ` · ${escapeHtml(item.notes)}` : ""}</p></div><div class="mini-stepper"><button data-action="cart-qty" data-id="${item.id}" data-delta="-1">−</button><strong>${item.qty}</strong><button data-action="cart-qty" data-id="${item.id}" data-delta="1">+</button></div></div>`).join("")}</div><div class="row-between"><strong>Total</strong><strong>${currency(total)}</strong></div><div class="divider"></div><button class="btn full" data-action="send-order" ${ui.cart.length ? "" : "disabled"}>Enviar a cocina</button></div>`, "cart-title");
}

function paymentModal() {
  const order = state.orders.find((candidate) => candidate.id === ui.modal.orderId);
  if (!order) return "";
  return modalShell(`<div class="modal-content"><button class="close-modal" data-action="close-modal">×</button><h2 id="payment-title">Cobrar mesa ${escapeHtml(order.table)}</h2><p>Total a cobrar</p><div class="metric accent"><span>Pedido #${escapeHtml(order.number)}</span><strong>${currency(calculateOrderTotal(order))}</strong></div><div class="form-grid"><button class="btn full" data-action="pay-order" data-method="cash">💵 Efectivo</button><button class="btn secondary full" data-action="pay-order" data-method="transfer">↗ Transferencia</button><button class="btn secondary full" data-action="pay-order" data-method="card">▣ Tarjeta</button></div></div>`, "payment-title");
}

function editProductModal() {
  const isNew = ui.modal.productId === "new";
  const product = isNew ? {
    id: "new", name: "", description: "", category: "Clásicas", image: ui.modal.image || "assets/app-icon.svg", active: true,
    sizes: [{ name: "Personal", price: 0 }, { name: "Mediana", price: 0 }, { name: "Familiar", price: 0 }]
  } : state.products.find((candidate) => candidate.id === ui.modal.productId);
  if (!product) return "";
  const image = ui.modal.image || product.image;
  return modalShell(`<div class="modal-content"><button class="close-modal" data-action="close-modal">×</button><h2 id="edit-title">${isNew ? "Nueva pizza" : `Editar ${escapeHtml(product.name)}`}</h2><form class="form-grid" data-form="product"><input type="hidden" name="id" value="${escapeHtml(product.id)}" /><div class="image-editor"><img src="${safeImage(image)}" alt="Vista previa" /><label class="btn secondary small">Cambiar foto<input name="image" type="file" accept="image/*" hidden /></label></div><label class="field-label">Nombre<input class="field" name="name" value="${escapeHtml(product.name)}" required /></label><label class="field-label">Descripción<textarea class="textarea" name="description" required>${escapeHtml(product.description)}</textarea></label><label class="field-label">Categoría<input class="field" name="category" value="${escapeHtml(product.category)}" required /></label><div class="price-grid">${product.sizes.map((size, index) => `<label class="field-label">${escapeHtml(size.name)}<input class="field" name="price${index}" inputmode="numeric" type="number" min="0" step="500" value="${Number(size.price) || 0}" required /></label>`).join("")}</div><label class="check-row"><input name="active" type="checkbox" ${product.active ? "checked" : ""} /> Visible en la carta</label><button class="btn full" type="submit">Guardar pizza</button></form></div>`, "edit-title");
}

function supportModal() {
  const report = ui.modal.report;
  return modalShell(`<div class="modal-content"><button class="close-modal" data-action="close-modal">×</button><h2 id="support-title">Reportar un problema</h2>${report ? `<p>Envía este reporte a la persona encargada de la app.</p><div class="token-box"><strong>${escapeHtml(report.token)}</strong><p>${escapeHtml(report.message)}</p><small>${roleLabel(report.diagnostic.role)} · ${formatDateTime(report.createdAt)} · v${escapeHtml(report.diagnostic.version)}</small></div><button class="btn full" data-action="copy-report">Copiar reporte completo</button>` : `<p>Describe qué ocurrió. El token guardará la pantalla, hora y versión para facilitar el diagnóstico.</p><form class="form-grid" data-form="support"><label class="field-label">¿Qué problema tuviste?<textarea class="textarea" name="message" required placeholder="Ej. marqué una pizza y no cambió de estado"></textarea></label><button class="btn full" type="submit">Crear token de soporte</button></form>`}</div>`, "support-title");
}

function render() {
  if (!ui.role) app.innerHTML = homeView();
  else if (ui.role === "waiter") app.innerHTML = waiterView();
  else if (ui.role === "kitchen") app.innerHTML = kitchenView();
  else app.innerHTML = adminView();
}

app.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "choose-role") {
    ui.role = target.dataset.role;
    ui.tab = ui.role === "waiter" ? "menu" : ui.tab;
    sessionStorage.setItem(ROLE_KEY, ui.role);
  } else if (action === "go-home") {
    ui.role = null; ui.modal = null; ui.adminAuthorized = false; sessionStorage.removeItem(ROLE_KEY);
  } else if (action === "set-tab") {
    if (ui.role === "admin") ui.adminTab = target.dataset.tab;
    else ui.tab = target.dataset.tab;
  } else if (action === "open-product") {
    ui.modal = { type: "product", productId: target.dataset.id, sizeIndex: 0, qty: 1, notes: "" };
  } else if (action === "select-size") {
    ui.modal.sizeIndex = Number(target.dataset.index);
  } else if (action === "product-qty") {
    ui.modal.qty = Math.max(1, Math.min(20, ui.modal.qty + Number(target.dataset.delta)));
  } else if (action === "add-to-cart") {
    const product = state.products.find((candidate) => candidate.id === ui.modal.productId);
    const size = product.sizes[ui.modal.sizeIndex];
    const matching = ui.cart.find((item) => item.productId === product.id && item.size === size.name && item.notes === ui.modal.notes);
    if (matching) matching.qty += ui.modal.qty;
    else ui.cart.push({ id: makeId("CART"), productId: product.id, name: product.name, size: size.name, unitPrice: Number(size.price), qty: ui.modal.qty, image: product.image, notes: ui.modal.notes || "" });
    ui.modal = null;
    showToast("Pizza agregada al pedido");
    return;
  } else if (action === "open-cart") {
    ui.modal = { type: "cart" };
  } else if (action === "cart-qty") {
    const item = ui.cart.find((candidate) => candidate.id === target.dataset.id);
    if (item) item.qty += Number(target.dataset.delta);
    ui.cart = ui.cart.filter((candidate) => candidate.qty > 0);
    if (!ui.cart.length) ui.modal = null;
  } else if (action === "send-order") {
    sendOrder();
    return;
  } else if (action === "open-payment") {
    ui.modal = { type: "payment", orderId: target.dataset.id };
  } else if (action === "pay-order") {
    const orderIndex = state.orders.findIndex((order) => order.id === ui.modal.orderId);
    if (orderIndex >= 0) touchState((draft) => { draft.orders[orderIndex] = markOrderPaid(draft.orders[orderIndex], target.dataset.method); }, "order-paid");
    ui.modal = null;
    showToast("Pago registrado en el cierre de hoy");
    return;
  } else if (action === "kitchen-status") {
    const orderIndex = state.orders.findIndex((order) => order.id === target.dataset.order);
    if (orderIndex >= 0) touchState((draft) => { draft.orders[orderIndex] = markItemStatus(draft.orders[orderIndex], target.dataset.item, target.dataset.status); }, `kitchen-${target.dataset.status}`);
    if (target.dataset.status === "out") showToast("Hora de salida guardada automáticamente");
    else render();
    return;
  } else if (action === "new-product") {
    ui.modal = { type: "edit-product", productId: "new", image: "" };
  } else if (action === "edit-product") {
    ui.modal = { type: "edit-product", productId: target.dataset.id, image: "" };
  } else if (action === "export-report") {
    downloadReport();
  } else if (action === "close-day") {
    closeDay();
    return;
  } else if (action === "open-support") {
    ui.modal = { type: "support", report: null };
  } else if (action === "copy-report") {
    const report = ui.modal?.report;
    await copyText(`${report.token}\nProblema: ${report.message}\nPantalla: ${roleLabel(report.diagnostic.role)} / ${report.diagnostic.tab}\nHora: ${formatDateTime(report.createdAt)}\nVersión: ${report.diagnostic.version}`);
    showToast("Reporte copiado");
    return;
  } else if (action === "sync-now") {
    await syncNow(true);
    return;
  } else if (action === "close-modal") {
    ui.modal = null;
  } else if (action === "modal-backdrop" && event.target === target) {
    ui.modal = null;
  }
  render();
});

app.addEventListener("input", (event) => {
  if (event.target.dataset.input === "search") {
    ui.search = event.target.value;
    const caret = event.target.selectionStart;
    render();
    const input = app.querySelector('[data-input="search"]');
    input?.focus(); input?.setSelectionRange(caret, caret);
  }
  if (event.target.dataset.input === "product-notes" && ui.modal?.type === "product") ui.modal.notes = event.target.value;
});

app.addEventListener("change", async (event) => {
  if (event.target.dataset.input === "table") { ui.table = event.target.value; render(); }
  if (event.target.name === "image" && event.target.files?.[0] && ui.modal?.type === "edit-product") {
    try {
      ui.modal.image = await resizeImage(event.target.files[0]);
      render();
    } catch {
      showToast("No se pudo leer esa imagen");
    }
  }
});

app.addEventListener("submit", async (event) => {
  const form = event.target.closest("[data-form]");
  if (!form) return;
  event.preventDefault();
  const data = new FormData(form);
  if (form.dataset.form === "admin-login") {
    if (String(data.get("pin")) === String(state.settings.adminPin)) { ui.adminAuthorized = true; ui.adminTab = "summary"; render(); }
    else showToast("PIN incorrecto");
  } else if (form.dataset.form === "product") {
    saveProduct(data);
  } else if (form.dataset.form === "settings") {
    touchState((draft) => { draft.settings.businessName = String(data.get("businessName")).trim(); draft.settings.tableCount = Math.max(1, Number(data.get("tableCount")) || 12); draft.settings.adminPin = String(data.get("adminPin")); }, "settings-updated");
    showToast("Ajustes guardados");
  } else if (form.dataset.form === "sync-settings") {
    setSyncConfig({ enabled: data.get("enabled") === "on", url: String(data.get("url") || "").trim(), anonKey: String(data.get("anonKey") || "").trim(), storeId: String(data.get("storeId") || "pizzaflow-demo").trim() });
    await syncNow(true);
  } else if (form.dataset.form === "support") {
    createProblemReport(String(data.get("message") || "").trim());
  }
});

function sendOrder() {
  if (!ui.cart.length) return;
  const now = new Date().toISOString();
  const number = Math.max(0, ...state.orders.map((order) => Number(order.number) || 0)) + 1;
  const items = ui.cart.flatMap((cartItem) => Array.from({ length: cartItem.qty }, () => ({
    id: makeId("ITM"), productId: cartItem.productId, name: cartItem.name, size: cartItem.size,
    unitPrice: cartItem.unitPrice, qty: 1, image: cartItem.image, notes: cartItem.notes,
    status: "pending", createdAt: now, updatedAt: now, outAt: null, deliveredAt: null
  })));
  const order = { id: makeId("ORD"), number, table: ui.table, items, status: "pending", paymentMethod: null, paidAt: null, createdAt: now, updatedAt: now };
  order.total = calculateOrderTotal(order);
  touchState((draft) => draft.orders.push(order), "order-created");
  ui.cart = []; ui.modal = null; ui.tab = "orders";
  showToast(`Pedido #${number} enviado a cocina`);
}

function saveProduct(data) {
  const id = String(data.get("id"));
  const now = new Date().toISOString();
  const old = state.products.find((product) => product.id === id);
  const product = {
    id: old?.id || makeId("PIZZA"), name: String(data.get("name")).trim(), description: String(data.get("description")).trim(), category: String(data.get("category")).trim(),
    image: ui.modal.image || old?.image || "assets/app-icon.svg", active: data.get("active") === "on",
    sizes: ["Personal", "Mediana", "Familiar"].map((name, index) => ({ name, price: Math.max(0, Number(data.get(`price${index}`)) || 0) })), updatedAt: now
  };
  touchState((draft) => {
    const index = draft.products.findIndex((candidate) => candidate.id === product.id);
    if (index >= 0) draft.products[index] = product; else draft.products.push(product);
  }, "product-updated");
  ui.modal = null;
  showToast("Pizza guardada en la carta");
}

function closeDay() {
  const report = dailyReport(state);
  if (!report.orderCount) return;
  const now = new Date().toISOString();
  touchState((draft) => {
    const existing = draft.closures.findIndex((closure) => closure.dateKey === report.dateKey);
    const closure = { id: existing >= 0 ? draft.closures[existing].id : makeId("CLOSE"), dateKey: report.dateKey, report, createdAt: existing >= 0 ? draft.closures[existing].createdAt : now, updatedAt: now };
    if (existing >= 0) draft.closures[existing] = closure; else draft.closures.push(closure);
  }, "daily-close");
  showToast("Cierre diario guardado");
}

function downloadReport() {
  const report = dailyReport(state);
  const blob = new Blob(["\uFEFF", reportToCsv(report)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url; link.download = `cierre-${report.dateKey}.csv`; link.click();
  URL.revokeObjectURL(url);
}

function createProblemReport(message) {
  const now = new Date().toISOString();
  let lastError = null;
  try { lastError = JSON.parse(sessionStorage.getItem("pizzaflow.lastError") || "null"); } catch { lastError = null; }
  const diagnostic = { message, role: ui.role, tab: ui.role === "admin" ? ui.adminTab : ui.tab, version: "0.1.0", at: now, device: navigator.userAgent.slice(0, 180), lastError, lastAudit: state.audit.slice(-5) };
  const report = { id: makeId("SUP"), token: createSupportToken(diagnostic, now), message, diagnostic, createdAt: now, updatedAt: now };
  touchState((draft) => draft.supportReports.push(report), "support-token-created");
  ui.modal = { type: "support", report };
  render();
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
  const input = document.createElement("textarea"); input.value = value; document.body.append(input); input.select(); document.execCommand("copy"); input.remove();
}

function resizeImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const image = new Image();
      image.onerror = reject;
      image.onload = () => {
        const max = 1200;
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", .82));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

window.addEventListener("error", (event) => {
  sessionStorage.setItem("pizzaflow.lastError", JSON.stringify({ message: event.message, at: new Date().toISOString() }));
});

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(console.error);
setInterval(() => { if (getSyncConfig().enabled && document.visibilityState === "visible") syncNow(false); }, 15000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && getSyncConfig().enabled) syncNow(false); });

render();
if (getSyncConfig().enabled) syncNow(false);

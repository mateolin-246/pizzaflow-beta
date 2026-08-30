import { mergeState } from "./core.js";

const CONFIG_KEY = "pizzaflow.sync.v1";

export function getSyncConfig() {
  try {
    return {
      enabled: false,
      url: "",
      anonKey: "",
      storeId: "pizzaflow-demo",
      ...JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}")
    };
  } catch {
    return { enabled: false, url: "", anonKey: "", storeId: "pizzaflow-demo" };
  }
}

export function setSyncConfig(config) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

function ready(config) {
  return Boolean(config?.enabled && config.url && config.anonKey && config.storeId);
}

function endpoint(config) {
  return `${config.url.replace(/\/$/, "")}/rest/v1/app_state`;
}

function headers(config, extra = {}) {
  return {
    apikey: config.anonKey,
    Authorization: `Bearer ${config.anonKey}`,
    "Content-Type": "application/json",
    ...extra
  };
}

export async function pullCloud(localState, config = getSyncConfig()) {
  if (!ready(config)) return { state: localState, status: "local" };
  const url = `${endpoint(config)}?store_id=eq.${encodeURIComponent(config.storeId)}&select=payload,updated_at`;
  const response = await fetch(url, { headers: headers(config) });
  if (!response.ok) throw new Error(`No se pudo leer la nube (${response.status})`);
  const rows = await response.json();
  if (!rows.length) {
    await pushCloud(localState, config);
    return { state: localState, status: "seeded" };
  }
  return { state: mergeState(localState, rows[0].payload), status: "synced" };
}

export async function pushCloud(state, config = getSyncConfig()) {
  if (!ready(config)) return { status: "local" };
  const response = await fetch(`${endpoint(config)}?on_conflict=store_id`, {
    method: "POST",
    headers: headers(config, { Prefer: "resolution=merge-duplicates,return=minimal" }),
    body: JSON.stringify({ store_id: config.storeId, payload: state, updated_at: state.meta.updatedAt })
  });
  if (!response.ok) throw new Error(`No se pudo guardar en la nube (${response.status})`);
  return { status: "synced" };
}

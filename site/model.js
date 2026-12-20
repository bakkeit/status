// Validate the exact allowlist for the public artifact and browser.
const ids = ["mx", "storage"];
const exact = (value, keys) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const timestamp = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) &&
  Number.isFinite(Date.parse(value));
const percent = (value) => Number.isInteger(value) && value >= 0 && value <= 100;

export function validateSnapshot(data) {
  if (
    !exact(data, ["version", "generated_at", "servers"]) ||
    data.version !== 3 ||
    !(data.generated_at === null || timestamp(data.generated_at)) ||
    !Array.isArray(data.servers) ||
    data.servers.length !== ids.length
  )
    throw Error("Invalid snapshot");
  const seen = new Set();
  for (const server of data.servers) {
    if (
      !exact(server, ["id", "observed_at", "metrics"]) ||
      !ids.includes(server.id) ||
      seen.has(server.id)
    )
      throw Error("Invalid server");
    seen.add(server.id);
    const m = server.metrics;
    if (m === null) {
      if (server.observed_at !== null)
        throw Error("Unavailable server has a timestamp");
      continue;
    }
    if (
      data.generated_at === null ||
      !timestamp(server.observed_at) ||
      Date.parse(server.observed_at) > Date.parse(data.generated_at) + 5000 ||
      !exact(m, ["cpu_percent", "memory_percent", "disk_percent", "maintenance"]) ||
      !percent(m.cpu_percent) ||
      !percent(m.memory_percent) ||
      !percent(m.disk_percent) ||
      !["clear", "attention", "unknown"].includes(m.maintenance)
    )
      throw Error("Invalid compact metrics");
  }
  return data;
}

export function serverState(server, now = Date.now()) {
  if (server.metrics === null) return "unavailable";
  if (
    now - Date.parse(server.observed_at) > 15 * 60 * 1000 ||
    Date.parse(server.observed_at) > now + 60_000
  )
    return "stale";
  return "fresh";
}

// Validate the detailed input before migrating a legacy snapshot.
const names = { mx: "mx.bakkeit.email", storage: "storage.bakkeit.cloud" };
const exact = (value, keys) =>
  value &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const number = (value) => Number.isFinite(value) && value >= 0;
const timestamp = (value) =>
  typeof value === "string" &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) &&
  Number.isFinite(Date.parse(value));
const text = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9 .()+_-]{1,64}$/.test(value);

export function validateSnapshot(data) {
  if (
    !exact(data, ["version", "generated_at", "servers"]) ||
    (data.version !== 1 && data.version !== 2) ||
    !(data.generated_at === null || timestamp(data.generated_at)) ||
    !Array.isArray(data.servers) ||
    data.servers.length !== 2
  )
    throw Error("Invalid snapshot");
  const seen = new Set();
  for (const server of data.servers) {
    if (
      !exact(server, ["id", "name", "observed_at", "metrics"]) ||
      seen.has(server.id) ||
      !Object.hasOwn(names, server.id) ||
      names[server.id] !== server.name ||
      !(server.observed_at === null || timestamp(server.observed_at))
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
      server.observed_at === null ||
      Date.parse(server.observed_at) > Date.parse(data.generated_at) + 5000 ||
      !exact(m, [
        "cpu_percent",
        "memory_total_bytes",
        "memory_available_bytes",
        "disks",
        "os_name",
        "os_version",
        "uptime_seconds",
        ...(data.version === 2 ? ["maintenance"] : []),
      ]) ||
      (data.version === 2 &&
        (!exact(m.maintenance, ["pending_updates", "reboot_required"]) ||
          !(m.maintenance.pending_updates === null ||
            (Number.isSafeInteger(m.maintenance.pending_updates) &&
              m.maintenance.pending_updates >= 0)) ||
          !(m.maintenance.reboot_required === null ||
            typeof m.maintenance.reboot_required === "boolean"))) ||
      !number(m.cpu_percent) ||
      m.cpu_percent > 100 ||
      !number(m.memory_total_bytes) ||
      m.memory_total_bytes === 0 ||
      !number(m.memory_available_bytes) ||
      m.memory_available_bytes > m.memory_total_bytes ||
      !number(m.uptime_seconds) ||
      !text(m.os_name) ||
      !text(m.os_version) ||
      !Array.isArray(m.disks) ||
      m.disks.length < 1 ||
      m.disks.length > 16
    )
      throw Error("Invalid metrics");
    const labels = new Set();
    for (const disk of m.disks) {
      if (
        !exact(disk, ["label", "total_bytes", "available_bytes"]) ||
        !/^(System|Data(?: [1-9][0-9]?)?)$/.test(disk.label) ||
        labels.has(disk.label) ||
        !number(disk.total_bytes) ||
        disk.total_bytes === 0 ||
        !number(disk.available_bytes) ||
        disk.available_bytes > disk.total_bytes
      )
        throw Error("Invalid disk");
      labels.add(disk.label);
    }
  }
  return data;
}

// Validate the source before projecting it to an explicit public allowlist.
export function toPublicSnapshot(snapshot) {
  const data = validateSnapshot(snapshot);

  return {
    version: 3,
    generated_at: data.generated_at,
    servers: data.servers.map(({ id, observed_at, metrics }) => ({
      id,
      observed_at,
      metrics: metrics && {
        cpu_percent: Math.floor(metrics.cpu_percent),
        memory_percent: usedPercent(metrics.memory_total_bytes, metrics.memory_available_bytes),
        disk_percent: Math.max(...metrics.disks.map(
          (disk) => usedPercent(disk.total_bytes, disk.available_bytes),
        )),
        maintenance: maintenanceState(metrics.maintenance),
      },
    })),
  };
}

function usedPercent(total, available) {
  return Math.floor(((total - available) / total) * 100);
}

function maintenanceState(maintenance) {
  if (maintenance?.pending_updates > 0 || maintenance?.reboot_required === true)
    return "attention";
  if (maintenance?.pending_updates === 0 && maintenance?.reboot_required === false)
    return "clear";
  return "unknown";
}

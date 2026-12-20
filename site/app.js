import { serverState, validateSnapshot } from "./model.js?v=3";

const container = document.querySelector("#servers");
const notice = document.querySelector("#notice");
const lastUpdate = document.querySelector("#last-update");
const labels = { mx: "E-post", storage: "Skylagring" };
const time = new Intl.DateTimeFormat("nb-NO", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Oslo",
});
let snapshot;

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function metric(label, percent) {
  const row = el("div", "metric");
  const title = el("div", "metric-title");
  title.append(el("span", "", label), el("span", "metric-value", `${percent} %`));
  const track = el("div", "track");
  track.setAttribute("role", "meter");
  track.setAttribute("aria-label", label);
  track.setAttribute("aria-valuemin", "0");
  track.setAttribute("aria-valuemax", "100");
  track.setAttribute("aria-valuenow", percent);
  const severity = percent >= 90 ? " critical" : percent >= 75 ? " warning" : "";
  const fill = el("div", `track-fill${severity}`);
  fill.style.width = `${percent}%`;
  track.append(fill);
  row.append(title, track);
  return row;
}

function card(server) {
  const state = serverState(server);
  const article = el("article", "server");
  const header = el("div", "card-header");
  header.append(
    el("h2", "", labels[server.id]),
    el("span", `badge ${state}`, {
      fresh: "Ferske målinger",
      stale: "Foreldede målinger",
      unavailable: "Målinger mangler",
    }[state]),
  );
  article.append(header);
  const m = server.metrics;
  if (!m) return article;

  const resources = el("div", "resources");
  resources.append(
    metric("CPU", m.cpu_percent),
    metric("Minne", m.memory_percent),
    metric("Mest brukte disk", m.disk_percent),
  );
  const maintenance = state === "fresh" ? m.maintenance : "unknown";
  const footer = el("dl", "maintenance");
  footer.append(
    el("dt", "", "Vedlikehold"),
    el("dd", maintenance, {
      clear: "Ingen kjente behov",
      attention: "Krever oppfølging",
      unknown: "Ukjent",
    }[maintenance]),
  );
  article.append(resources, footer);
  return article;
}

function render() {
  if (!snapshot) return;
  container.replaceChildren(...snapshot.servers.map(card));
  const timestamp = snapshot.generated_at;
  if (timestamp) {
    const updated = el("time", "", time.format(new Date(timestamp)));
    updated.dateTime = timestamp;
    lastUpdate.replaceChildren(updated, " · norsk tid");
  } else {
    lastUpdate.textContent = "Ingen målinger ennå";
  }
}

async function refresh() {
  try {
    const response = await fetch("./status.json?updated=" + Date.now(), {
      cache: "no-store",
    });
    if (!response.ok) throw Error("Snapshot unavailable");
    snapshot = validateSnapshot(await response.json());
    notice.hidden = true;
  } catch {
    notice.textContent = "Kunne ikke hente nye målinger.";
    notice.hidden = false;
    snapshot ??= {
      generated_at: null,
      servers: Object.keys(labels).map((id) => ({ id, metrics: null })),
    };
  }
  render();
}

await refresh();
setInterval(refresh, 60_000);
setInterval(render, 30_000);

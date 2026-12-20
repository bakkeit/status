import { chromium } from "playwright";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
const preview = spawn(process.execPath, ["scripts/preview.mjs"], {
  stdio: "ignore",
  env: { ...process.env, PORT: "4174" },
});
for (let attempt = 0; attempt < 30; attempt++) {
  try {
    if ((await fetch("http://127.0.0.1:4174/")).ok) break;
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 100));
}

const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const now = new Date().toISOString();
  const fixture = {
    version: 3,
    generated_at: now,
    servers: [
      {
        id: "mx",
        observed_at: now,
        metrics: { cpu_percent: 12, memory_percent: 46, disk_percent: 91, maintenance: "attention" },
      },
      {
        id: "storage",
        observed_at: now,
        metrics: { cpu_percent: 4, memory_percent: 27, disk_percent: 60, maintenance: "clear" },
      },
    ],
  };
  await page.route("**/status.json*", (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto("http://127.0.0.1:4174/");
  await page.getByText("Ferske målinger", { exact: true }).first().waitFor();
  assert.equal(await page.locator("[role=meter]").count(), 6);
  assert.equal(await page.locator("#last-update time").getAttribute("datetime"), now);
  await page.getByRole("heading", { name: "E-post", exact: true }).waitFor();
  await page.getByText("Krever oppfølging", { exact: true }).waitFor();
  await page.getByText("Ingen kjente behov", { exact: true }).waitFor();
  assert.equal(await page.getByText(/Infrastruktur|Helsinki|Mailcow|Nextcloud/).count(), 0);
  assert.equal(
    await page
      .locator(".track-fill")
      .first()
      .evaluate((el) => el.getBoundingClientRect().width > 0),
    true,
  );
  await page.screenshot({ path: "artifacts/desktop.png", fullPage: true });
  await page.setViewportSize({ width: 320, height: 844 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({ path: "artifacts/mobile.png", fullPage: true });
  fixture.servers[0].observed_at = new Date(
    Date.now() - 16 * 60_000,
  ).toISOString();
  fixture.servers[1].metrics = null;
  fixture.servers[1].observed_at = null;
  await page.reload();
  await page.getByText("Foreldede målinger", { exact: true }).waitFor();
  await page.getByText("Målinger mangler", { exact: true }).waitFor();
  assert.equal(await page.getByText("Krever oppfølging", { exact: true }).count(), 0);
  assert.equal(await page.getByText("Ukjent", { exact: true }).count(), 1);
  await page.route("**/status.json*", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.reload();
  await page
    .getByText("Kunne ikke hente nye målinger.", { exact: false })
    .waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  preview.kill();
}
console.log(
  "Browser checks passed: desktop, mobile, meters, stale, partial failure and HTTP failure.",
);

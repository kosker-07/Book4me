import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const web = new URL("../../web/", import.meta.url);
const types = { html: "text/html", js: "text/javascript", css: "text/css" };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const file = new URL("." + (path === "/" ? "/index.html" : path), web);
  if (!file.href.startsWith(web.href)) return res.writeHead(404).end();
  try {
    const content = await readFile(file);
    res.writeHead(200, { "Content-Type": types[path.split(".").at(-1)] || (path === "/" ? types.html : "application/octet-stream") });
    res.end(content);
  } catch {
    res.writeHead(404).end();
  }
});

const agencyId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const contract = {
  id: "33333333-3333-4333-8333-333333333333", agencyId, version: 2,
  startsOn: "2026-01-01", endsOn: "2026-12-31", services: ["Hotel", "Transfer"],
  currencies: ["EUR", "TRY"], extraTerms: "Annual service review", paymentTerms: "Payment within 30 days",
};
const current = "/api/dmc/contracts/current";
const sign = "/api/dmc/contracts/2/sign";
const closed = "DMC_PANEL_CLOSED";
let browser;
let base;

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server.close();
});

function signature(side, signerUserId, language, signedAt) {
  return { side, signerUserId, language, signedAt, agencyId, contractId: contract.id, version: 2, accepted: true };
}

async function open(t, { role = "master_agency", latest = contract, gate = closed, viewport, login = false } = {}) {
  const page = await browser.newPage({ locale: "en-US", viewport });
  t.after(() => page.close());
  page.setDefaultTimeout(3500);
  const calls = [];
  const submissions = [];
  const bed4book = latest ? signature("bed4book", "bed4book-officer", null, "2026-11-20T09:00:00.000Z") : null;
  let dmc = null;
  let authenticated = !login;
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/api/auth/session") return route.fulfill({ json: { authenticated, userId, role, agencyId } });
    if (path === "/api/auth/login") {
      authenticated = true;
      return route.fulfill({ json: { user: { id: userId, role, agencyId } } });
    }
    if (path.startsWith("/api/dmc/")) calls.push({ method, path });
    if (role === "master_agency" && method === "GET" && path === current) {
      return route.fulfill({ json: { contract: latest, signatures: { bed4book, dmc }, languages: ["en", "tr", "ar", "ru"] } });
    }
    if (role === "master_agency" && method === "POST" && path === sign) {
      const payload = request.postDataJSON();
      submissions.push(payload);
      dmc = signature("dmc", userId, payload.language, "2026-11-22T15:30:00.000Z");
      return route.fulfill({ status: 201, json: dmc });
    }
    return route.fulfill({ status: 403, json: { error: gate } });
  });
  await page.goto(base);
  if (login) {
    await page.getByTestId("login-email").fill("dmc@example.test");
    await page.getByTestId("login-password").fill("fixture-password");
    await page.getByTestId("login-submit").click();
  }
  return { page, calls, submissions };
}

test("S1-042g-UI-a shows the latest terms and both signature slots in the chosen reading language", async (t) => {
  const { page, calls } = await open(t);
  const screen = page.getByTestId("dmc-contract-sign");
  await screen.getByRole("combobox").waitFor();
  for (const text of ["2", "Hotel", "Transfer", "EUR", "TRY", contract.extraTerms, contract.paymentTerms]) {
    assert.ok((await screen.innerText()).includes(text), text);
  }
  assert.ok((await screen.getByTestId("contract-signature-bed4book").innerText()).includes("bed4book-officer"));
  assert.match(await screen.getByTestId("contract-signature-dmc").innerText(), /not signed|pending/i);
  const language = screen.getByRole("combobox");
  assert.deepEqual(await language.locator("option").evaluateAll((options) => options.map(({ value }) => value)), ["en", "tr", "ar", "ru"]);
  await language.selectOption("ar");
  assert.equal(await screen.getAttribute("lang"), "ar");
  assert.equal(await screen.getAttribute("dir"), "rtl");
  assert.deepEqual(calls, [{ method: "GET", path: current }]);
});

test("S1-042g-UI-b requires acceptance and displays the resulting DMC signer and time", async (t) => {
  const { page, calls, submissions } = await open(t, { gate: "DMC_CONTRACT_OUT_OF_TERM" });
  const screen = page.getByTestId("dmc-contract-sign");
  await screen.waitFor();
  await screen.getByRole("combobox").selectOption("tr");
  const accept = screen.getByRole("checkbox");
  const submit = screen.getByRole("button", { name: /sign|imzala/i });
  assert.equal(await submit.isDisabled(), true);
  assert.deepEqual(submissions, []);
  await accept.check();
  assert.equal(await submit.isEnabled(), true);
  await accept.uncheck();
  assert.equal(await submit.isDisabled(), true);
  await accept.check();
  await submit.click();
  const slot = screen.getByTestId("contract-signature-dmc");
  await slot.getByText(userId, { exact: true }).waitFor();
  const time = slot.locator('time[datetime="2026-11-22T15:30:00.000Z"]');
  assert.ok((await time.innerText()).trim());
  assert.deepEqual(submissions, [{ accept: true, language: "tr" }]);
  assert.deepEqual(calls.filter(({ path }) => path !== current), [{ method: "POST", path: sign }]);
});

test("S1-042g-UI-c shows an empty state without signing controls when there is no contract", async (t) => {
  const { page, calls } = await open(t, { latest: null });
  const screen = page.getByTestId("dmc-contract-sign");
  await screen.getByText(/no contract/i).waitFor();
  assert.equal(await screen.getByRole("checkbox").count(), 0);
  assert.deepEqual(calls, [{ method: "GET", path: current }]);
});

test("S1-042h-UI-d keeps contract review and signing out of sub-agency sessions", async (t) => {
  const { page, calls } = await open(t, { role: "sub_agency" });
  await page.locator("#app:not(.hidden)").waitFor();
  assert.equal(await page.getByTestId("dmc-contract-sign").count(), 0);
  assert.deepEqual(calls, []);
});

for (const width of [1440, 390]) {
  test(`closed-panel login lands on the responsive contract screen at ${width}px`, async (t) => {
    const { page, calls } = await open(t, { login: true, viewport: { width, height: 900 } });
    const screen = page.getByTestId("dmc-contract-sign");
    const language = screen.getByRole("combobox");
    await language.waitFor();
    if (width === 390) await language.selectOption("ar");
    assert.equal(await page.locator("#headerNav").isVisible(), false);
    assert.equal(await page.locator("#menuToggle").isVisible(), false);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(calls, [{ method: "GET", path: current }]);
    if (process.env.CAPTURE_DMC_CONTRACT_SCREENSHOTS === "1") {
      await page.screenshot({
        path: `tests/e2e/screenshots/dmc-contract-sign/contract-${width}.png`,
        fullPage: true,
      });
    }
  });
}

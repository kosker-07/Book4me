// #723 UI-R4: AI Center tabs are one language, accessible tabs, and every tab shows translated, labelled content.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { expect } from "playwright/test";

const webRoot = new URL("../../web/", import.meta.url);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  try {
    const file = new URL(pathname === "/" ? "index.html" : pathname.slice(1), webRoot);
    if (!file.href.startsWith(webRoot.href)) throw new Error("outside");
    response.setHeader("Content-Type", types[file.pathname.slice(file.pathname.lastIndexOf("."))] ?? "application/octet-stream");
    response.end(await readFile(file));
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
const agents = ["owner-assistant", "4guard"].map((id, i) => ({ id, enabled: i === 0, tokens_today: 10, last_run_status: "completed", model: "m", daily_token_budget: 1000 }));
const expected = {
  en: { tabs: ["Agents", "Approvals", "Runs", "Notify rules", "Agent settings", "ATLAS did", "ATLAS policy", "AI per DMC", "Usage", "Providers"] /* CHANGED on purpose (#1200): three operator tabs; CHANGED on purpose (#1127): ATLAS did + ATLAS policy */, approve: "Approve", empty: "No pending approvals", save: "Save", high: "High risk" },
  tr: { tabs: ["Ajanlar", "Onaylar", "Çalışmalar", "Bildirim kuralları", "Asistan ayarları", "ATLAS'ın yaptıkları", "ATLAS politikası", "DMC bazlı AI", "Kullanım", "Sağlayıcılar"], approve: "Onayla", empty: "Bekleyen onay yok", save: "Kaydet", high: "Yüksek risk" },
  ar: { tabs: ["المساعدون", "الموافقات", "عمليات التشغيل", "قواعد الإشعارات", "إعدادات المساعدين", "ما فعله ATLAS", "سياسة ATLAS", "الذكاء الاصطناعي لكل DMC", "الاستخدام", "المزوّدون"], approve: "موافقة", empty: "لا توجد موافقات معلّقة", save: "حفظ", high: "مخاطرة عالية" },
  ru: { tabs: ["Агенты", "Согласования", "Запуски", "Правила уведомлений", "Настройки агентов", "Что сделал ATLAS", "Политика ATLAS", "ИИ по DMC", "Расход", "Провайдеры"], approve: "Согласовать", empty: "Нет ожидающих согласований", save: "Сохранить", high: "Высокий риск" },
};
let browser;
try {
  browser = await chromium.launch();
  for (const [language, l] of Object.entries(expected)) {
    for (const pending of [true, false]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: language });
      const profile = { id: "op", userId: "op", role: "system_admin", agencyId: null, language };
      await page.route("**/api/**", route => {
        const { pathname } = new URL(route.request().url());
        if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
        if (pathname === "/api/me") return route.fulfill({ json: profile });
        if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: true, items: agents } });
        if (pathname === "/api/ai/approvals") return route.fulfill({ json: { items: pending ? [{ id: "p1", agent_id: "pricing", risk: "high", summary: "Raise margin", amount_eur: 10, created_at: "2026-11-25T10:00:00Z" }] : [] } });
        return route.fulfill({ json: { items: [] } });
      });
      await page.goto("http://127.0.0.1:" + server.address().port + "/?page=ai-center");
      const tablist = page.getByRole("tablist");
      await expect(tablist).toBeVisible();
      const tabs = tablist.getByRole("tab");
      await expect(tabs).toHaveText(l.tabs);
      await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "true");
      // one active tab at a time, arrow keys move between tabs (mirrored in RTL)
      await tabs.nth(0).focus();
      await page.keyboard.press(language === "ar" ? "ArrowLeft" : "ArrowRight");
      await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
      await expect(tabs.nth(0)).toHaveAttribute("aria-selected", "false");
      if (pending) {
        await expect(page.getByTestId("ai-approve")).toHaveText(l.approve);
        await expect(page.locator(".ai-risk-chip")).toHaveText(l.high);
      } else {
        await expect(page.getByText(l.empty)).toBeVisible();
      }
      // settings: labelled fields per agent and exactly one primary save button
      await tabs.nth(4).click();
      await expect(page.locator(".ai-settings-group")).toHaveCount(2);
      await expect(page.getByTestId("ai-agent-save")).toHaveCount(1);
      await expect(page.getByTestId("ai-agent-save")).toHaveText(l.save);
      await expect(page.getByRole("spinbutton").first()).toBeVisible();
      expect(await page.locator(".ai-settings-group").first().locator("label").count(), "settings fields are labelled").toBeGreaterThanOrEqual(3);
      await page.close();
    }
  }
  // #807 REJ-FIX: disabling an agent in Agent settings hides its chat button at once (no reload)
  {
    const state = agents.map((x) => ({ ...x }));
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "en" });
    const profile = { id: "op", userId: "op", role: "system_admin", agencyId: null, language: "en" };
    await page.route("**/api/**", async (route) => {
      const req = route.request(), { pathname } = new URL(req.url());
      if (pathname === "/api/auth/session") return route.fulfill({ json: { ...profile, authenticated: true } });
      if (pathname === "/api/me") return route.fulfill({ json: profile });
      if (pathname.startsWith("/api/ai/agents/") && req.method() === "PATCH") { const id = decodeURIComponent(pathname.split("/").pop()); Object.assign(state.find((x) => x.id === id), JSON.parse(req.postData())); return route.fulfill({ json: state.find((x) => x.id === id) }); }
      if (pathname === "/api/ai/agents") return route.fulfill({ json: { configured: true, items: state } });
      return route.fulfill({ json: { items: [] } });
    });
    await page.goto("http://127.0.0.1:" + server.address().port + "/?page=ai-center");
    await expect(page.locator("#aiAssistBtn")).toBeVisible(); // ATLAS (owner-assistant) is on
    await page.getByRole("tablist").getByRole("tab").nth(4).click();
    await page.locator(".ai-settings-group").first().locator('input[type="checkbox"]').uncheck();
    await page.getByTestId("ai-agent-save").click();
    await expect(page.locator("#aiAssistBtn")).toBeHidden(); // gone without a reload
    await page.close();
  }
  console.log("ok - #723 AI Center tabs: one language per screen, accessible tabs, labelled settings (en/tr/ar/ru)");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
}

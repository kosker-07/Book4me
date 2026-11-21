import assert from "node:assert/strict";
import { chromium } from "playwright";
import { bookingNoteFixture, initialNote, password, revisedNote } from "../server/fixtures/booking-note.ts";

assert.ok(process.env.DATABASE_URL, "A local test DATABASE_URL is required");

const browser = await chromium.launch();
let fixture;
try {
  fixture = await bookingNoteFixture();
  const operator = await browser.newContext({ locale: "tr-TR" });
  const owner = await browser.newContext({ locale: "tr-TR" });
  const openBooking = async (context, email) => {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.goto(fixture.base + "/app/");
    await page.getByTestId("login-email").fill(email);
    await page.getByTestId("login-password").fill(password);
    await page.getByTestId("login-submit").click();
    await page.locator("#app").waitFor();
    await page.goto(fixture.base + "/app/?page=booking-detail&id=" + fixture.booking);
    await page.getByRole("heading", { name: "Notlar", exact: true }).waitFor();
    return page;
  };

  const operatorPage = await openBooking(operator, fixture.operatorEmail);
  await operatorPage.getByText(initialNote, { exact: true }).waitFor();
  await operatorPage.getByRole("button", { name: "Notu düzenle" }).click();
  await operatorPage.getByRole("textbox", { name: "Not" }).fill(revisedNote);
  await operatorPage.getByRole("button", { name: "Kaydet", exact: true }).click();
  await operatorPage.getByText(revisedNote, { exact: true }).waitFor();

  const ownerPage = await openBooking(owner, fixture.ownerEmail);
  await ownerPage.getByText(revisedNote, { exact: true }).waitFor();
  await ownerPage.getByText("Not güncellendi", { exact: true }).waitFor();
  assert.equal(await ownerPage.getByRole("button", { name: "Notu düzenle" }).count(), 0);
  assert.equal(await ownerPage.getByText(fixture.operator, { exact: false }).count(), 0);
} finally {
  await browser.close();
  await fixture?.close();
}

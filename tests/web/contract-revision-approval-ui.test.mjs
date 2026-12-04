import assert from "node:assert/strict";
import test from "node:test";
import { contractRevisionPanel } from "../../web/contract-import.js";
import { equalKeys, setLanguage, supportedLanguages } from "../../web/i18n.js";

class Element {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.attributes = {};
    this.isConnected = true;
  }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) {
    this.attributes[name] = value;
    if (name === "data-testid") this.dataset.testid = value;
  }
}
const find = (root, predicate) => predicate(root) ? root : root.children.map(child => find(child, predicate)).find(Boolean);
const control = (root, id) => find(root, element => element.dataset.testid === "excel-revision-" + id);
const version = "a".repeat(64);
const contractId = "contract-1";
const rate = { room: "Family", board: "AI", from: "2026-12-01", to: "2026-12-31", combination: "2+1", currency: "EUR" };
const warningTexts = {
  en: "10% or more",
  tr: "%10 veya daha fazla",
  ar: "10٪ أو أكثر",
  ru: "10% или больше",
};
assert.ok(equalKeys());
for (const lang of supportedLanguages) {
  for (const scenario of ["at threshold", "below threshold", "wrong approval", "missing prepare gate"]) {
    test(lang + " / " + scenario, async t => {
      const previousDocument = globalThis.document;
      globalThis.document = { createElement: tag => new Element(tag) };
      t.after(() => { if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument; });
      setLanguage(lang);
      const needsSecond = scenario !== "below threshold";
      const calls = [];
      t.mock.method(globalThis, "fetch", async (path, request) => {
        assert.ok(path.startsWith("/api/admin/contracts/" + contractId + "/excel-revision-"));
        assert.equal(request.method, "POST");
        const action = path.split("excel-revision-").at(-1);
        calls.push(action);
        const response = {
          preview: { contractId, version, readOnly: true, unresolvedCount: 0, differences: [{
            kind: "price", rowId: "b".repeat(64), supportedPrice: true,
            system: [{ ...rate, amount: 1000 }], workbook: [{ ...rate, amount: needsSecond ? 900 : 901 }],
          }] },
          prepare: { revisionId: "revision-1", version, needsSecond: scenario === "missing prepare gate" ? undefined : needsSecond, applied: false },
          "price-review": { revisionId: scenario === "wrong approval" ? "another-revision" : "revision-1", version, approved: true, applied: false },
          apply: { contractId, versionId: "confirmed-version", updatedNights: 1 },
        };
        if (action === "prepare") {
          assert.equal(request.headers["X-Revision-Version"], version);
          assert.equal(request.headers["X-File-Name"], encodeURIComponent("Revizyon Şubat.xlsx"));
          assert.deepEqual(JSON.parse(request.headers["X-Revision-Selection"]), ["b".repeat(64)]);
        }
        if (action === "price-review" || action === "apply") {
          assert.deepEqual(JSON.parse(request.body), { revisionId: "revision-1", version, approve: true });
        }
        assert.ok(Object.hasOwn(response, action));
        return { ok: true, json: async () => response[action] };
      });
      const panel = contractRevisionPanel(contractId, "Hotel");
      const file = control(panel, "file");
      file.files = [{ name: "Revizyon Şubat.xlsx" }];
      file.onchange();
      await find(panel, element => element.tag === "form").onsubmit({ preventDefault() {} });
      const row = control(panel, "select-row");
      row.checked = true;
      row.onchange();
      const warning = control(panel, "price-warning");
      const apply = control(panel, "apply");
      const second = control(panel, "second");
      assert.equal(warning.attributes.role, "alert");
      assert.ok(warning.textContent.includes(warningTexts[lang]));
      assert.equal(warning.hidden, true);
      assert.equal(apply.hidden, true);
      await control(panel, "prepare").onclick();
      if (scenario === "missing prepare gate") {
        assert.equal(apply.hidden, true);
        assert.equal(second.hidden, true);
        assert.deepEqual(calls, ["preview", "prepare"]);
        return;
      }
      assert.equal(warning.hidden, !needsSecond);
      assert.equal(apply.hidden, needsSecond);
      assert.equal(second.hidden, !needsSecond);
      if (needsSecond) {
        await second.onclick();
        if (scenario === "wrong approval") {
          assert.equal(apply.hidden, true);
          assert.equal(warning.hidden, false);
          assert.deepEqual(calls, ["preview", "prepare", "price-review"]);
          return;
        }
      }
      assert.equal(warning.hidden, true);
      assert.equal(apply.hidden, false);
      assert.deepEqual(calls, needsSecond ? ["preview", "prepare", "price-review"] : ["preview", "prepare"]);
      await apply.onclick();
      assert.equal(apply.hidden, true);
      assert.deepEqual(calls, needsSecond ? ["preview", "prepare", "price-review", "apply"] : ["preview", "prepare", "apply"]);
    });
  }
}

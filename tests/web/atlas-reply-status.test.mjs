import assert from "node:assert/strict";
import test from "node:test";
import { atlasUnavailableNotice } from "../../web/atlas-reply-status.js";
import { t, supportedLanguages, equalKeys } from "../../web/i18n.js";

test("S2-A4-AC04 queued ATLAS answer names unavailable provider in all four locales", () => {
  assert.ok(equalKeys());
  for (const lang of supportedLanguages) {
    const translate = key => t(key, lang);
    const expected = translate("ai.assistant.noEligibleProvider");
    assert.notEqual(expected, "ai.assistant.noEligibleProvider", lang);
    assert.notEqual(expected, translate("ai.assistant.noResponse"), lang);
    assert.equal(atlasUnavailableNotice({ status:"queued_no_provider" }, translate), expected, lang);
    assert.equal(atlasUnavailableNotice({ status:"failed", error:"AI_NO_PROVIDER", answer:"Partial answer" }, translate), expected);
    for (const result of [{status:"done",answer:""},{status:"failed",error:"AI_PROVIDER_503"},{status:"disabled"},null])
      assert.equal(atlasUnavailableNotice(result, translate), null);
  }
});

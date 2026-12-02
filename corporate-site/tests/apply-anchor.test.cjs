#!/usr/bin/env node
// #1178 / #912 section 2: the login card's "Apply" link goes to the corporate site's partner application panel. Run: node corporate-site/tests/apply-anchor.test.cjs
// Fails when the panel loses its id or the link points at an anchor that does not exist on the site.
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..", "..");
const site = fs.readFileSync(path.join(root, "corporate-site", "index.html"), "utf8"), app = fs.readFileSync(path.join(root, "web", "index.html"), "utf8");
const link = app.match(/<a[^>]*data-testid="login-apply"[^>]*>/) ?? app.match(/<a[^>]*href="https:\/\/bed4book\.com\/#[^"]*"[^>]*>/);
assert(link, "the login card has no Apply link");
const anchor = link[0].match(/href="https:\/\/bed4book\.com\/#([^"]+)"/)?.[1];
assert(anchor, "the Apply link does not point at an anchor on bed4book.com: " + link[0]);
const holders = [...site.matchAll(new RegExp('<[^>]*\\sid="' + anchor + '"[^>]*>', "g"))].map((m) => m[0]);
assert.equal(holders.length, 1, "exactly one element with id=\"" + anchor + "\" on the corporate site");
assert.match(holders[0], /\sdata-partner[\s>]/, "#" + anchor + " is the partner application panel (data-partner), not another section");
console.log("ok - login Apply link -> bed4book.com/#" + anchor + " = the partner application panel");

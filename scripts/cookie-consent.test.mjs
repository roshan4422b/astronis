import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  COOKIE_CONSENT_VERSION,
  createCookieConsent,
  defaultCookiePreferences,
  parseCookieConsent,
} from "../src/lib/cookie-consent.ts";

test("accept, reject, and custom preferences persist as valid records", () => {
  const acceptAll = createCookieConsent({
    necessary: true,
    functional: true,
    analytics: true,
    marketing: true,
  }, 100);
  const rejectAll = createCookieConsent(defaultCookiePreferences, 101);
  const custom = createCookieConsent({
    necessary: true,
    functional: true,
    analytics: false,
    marketing: true,
  }, 102);

  assert.deepEqual(parseCookieConsent(JSON.stringify(acceptAll), 102), acceptAll);
  assert.deepEqual(parseCookieConsent(JSON.stringify(rejectAll), 102), rejectAll);
  assert.deepEqual(parseCookieConsent(JSON.stringify(custom), 102), custom);
});

test("invalid, future, or outdated consent causes the banner to be eligible to show", () => {
  assert.equal(parseCookieConsent(null, 100), null);
  assert.equal(parseCookieConsent("not-json", 100), null);
  assert.equal(parseCookieConsent(JSON.stringify({
    necessary: true,
    functional: false,
    analytics: false,
    marketing: false,
    version: "older-version",
    timestamp: 100,
  }), 100), null);
  assert.equal(parseCookieConsent(JSON.stringify({
    necessary: true,
    functional: "false",
    analytics: false,
    marketing: false,
    version: COOKIE_CONSENT_VERSION,
    timestamp: 100,
  }), 100), null);
  assert.equal(parseCookieConsent(JSON.stringify({
    necessary: true,
    functional: false,
    analytics: false,
    marketing: false,
    version: COOKIE_CONSENT_VERSION,
    timestamp: 101,
  }), 100), null);
});

test("saved consent suppresses initial banner rendering and Reject All shares Manage Cookies styling", async () => {
  const [component, css] = await Promise.all([
    readFile(new URL("../src/app/_components/cookie-consent.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/_components/cookie-consent.module.css", import.meta.url), "utf8"),
  ]);
  assert.match(component, /useState\(false\)/);
  assert.match(component, /setBannerVisible\(!savedConsent\)/);
  assert.match(component, /window\.addEventListener\("storage", onStorageChange\)/);
  assert.match(component, /className=\{\`\$\{styles\.button\} \$\{styles\.manage\}\`\} onClick=\{rejectAll\}/);
  assert.match(css, /\.manage\s*\{[^}]*color:\s*#fff;[^}]*background:\s*transparent;[^}]*border:\s*1px solid/s);
  assert.match(css, /\.button:focus-visible/);
  assert.match(css, /\.button:active/);
});

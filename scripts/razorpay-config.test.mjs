import assert from "node:assert/strict";
import test from "node:test";
import {
  getRazorpayConfigReadiness,
  isRazorpayConfigReady,
} from "../src/lib/razorpay-config.ts";

const credentials = {
  keySecret: "mock-api-secret",
  webhookSecret: "mock-webhook-secret",
};

test("accepts matching Test credentials without enabling Live payments", () => {
  assert.equal(isRazorpayConfigReady({
    ...credentials,
    mode: "test",
    keyId: "rzp_test_mock",
  }), true);
});

test("accepts matching Live credentials only with the explicit Live opt-in", () => {
  assert.equal(isRazorpayConfigReady({
    ...credentials,
    mode: "live",
    livePaymentsEnabled: "true",
    keyId: "rzp_live_mock",
  }), true);
});

test("rejects missing or invalid mode instead of silently defaulting to Test", () => {
  for (const mode of [undefined, "", "production"]) {
    assert.equal(isRazorpayConfigReady({
      ...credentials,
      mode,
      keyId: "rzp_test_mock",
    }), false);
  }
});

test("normalizes explicit mode casing and surrounding whitespace", () => {
  assert.equal(isRazorpayConfigReady({
    ...credentials,
    mode: " TEST ",
    keyId: "rzp_test_mock",
  }), true);
});

test("rejects key prefixes that do not match the selected mode", () => {
  assert.equal(isRazorpayConfigReady({
    ...credentials,
    mode: "test",
    keyId: "rzp_live_mock",
  }), false);
  assert.equal(isRazorpayConfigReady({
    ...credentials,
    mode: "live",
    livePaymentsEnabled: "true",
    keyId: "rzp_test_mock",
  }), false);
});

test("rejects Live mode unless explicitly enabled", () => {
  for (const livePaymentsEnabled of [undefined, "false", "TRUE"]) {
    assert.equal(isRazorpayConfigReady({
      ...credentials,
      mode: "live",
      livePaymentsEnabled,
      keyId: "rzp_live_mock",
    }), false);
  }
});

test("rejects missing API or webhook secrets", () => {
  assert.equal(isRazorpayConfigReady({
    mode: "test",
    keyId: "rzp_test_mock",
    keySecret: "",
    webhookSecret: credentials.webhookSecret,
  }), false);
  assert.equal(isRazorpayConfigReady({
    mode: "test",
    keyId: "rzp_test_mock",
    keySecret: credentials.keySecret,
    webhookSecret: "",
  }), false);
});

test("reports only boolean readiness checks when Live configuration is incomplete", () => {
  assert.deepEqual(getRazorpayConfigReadiness({
    mode: undefined,
    livePaymentsEnabled: undefined,
    keyId: "rzp_live_mock",
    keySecret: credentials.keySecret,
    webhookSecret: credentials.webhookSecret,
  }), {
    modeValid: false,
    livePaymentsOptedIn: false,
    keyIdPresent: true,
    keyIdPrefixMatchesMode: false,
    keySecretPresent: true,
    webhookSecretPresent: true,
    configured: false,
  });
});

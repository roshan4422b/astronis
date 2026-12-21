import assert from "node:assert/strict";
import test from "node:test";
import {
  consultationFeeSubunits,
  getRazorpayConfigReadiness,
  getRazorpayPaymentPageUrl,
  isPaymentCurrency,
  isRazorpayConfigReady,
  parsePaymentCurrency,
} from "../src/lib/razorpay-config.ts";

const credentials = {
  keySecret: "mock-api-secret",
  webhookSecret: "mock-webhook-secret",
};

test("supports the configured INR and USD consultation fees without conversion", () => {
  assert.equal(consultationFeeSubunits("INR"), 50_000);
  assert.equal(consultationFeeSubunits("USD"), 10_000);
  assert.equal(parsePaymentCurrency(" usd "), "USD");
  assert.equal(parsePaymentCurrency("EUR"), null);
  assert.equal(isPaymentCurrency("INR"), true);
  assert.equal(isPaymentCurrency("EUR"), false);
});

test("accepts HTTPS Razorpay Payment Page URLs in production", () => {
  const paymentPageUrls = [
    "https://rzp.io/l/astronis",
    "https://pages.razorpay.com/astronis",
    "https://rzp.io/rzp/5Dxl1eTg",
  ];
  for (const paymentPageUrl of paymentPageUrls) {
    assert.equal(getRazorpayPaymentPageUrl(paymentPageUrl, {
      nodeEnv: "production",
      vercelEnv: "production",
    }), paymentPageUrl);
  }
});

test("allows a localhost mock in development and an HTTPS mock in Preview only", () => {
  assert.equal(getRazorpayPaymentPageUrl("http://localhost:3210/mock-payment", {
    nodeEnv: "development",
  }), "http://localhost:3210/mock-payment");
  assert.equal(getRazorpayPaymentPageUrl("https://mock-payment.example.test/checkout", {
    nodeEnv: "production",
    vercelEnv: "preview",
  }), "https://mock-payment.example.test/checkout");
  assert.equal(getRazorpayPaymentPageUrl("http://localhost:3210/mock-payment", {
    nodeEnv: "production",
    vercelEnv: "preview",
  }), null);
  assert.equal(getRazorpayPaymentPageUrl("http://localhost:3210/mock-payment", {
    vercelEnv: "production",
  }), null);
});

test("rejects unapproved production hosts, insecure Razorpay URLs, and malformed URLs", () => {
  for (const paymentPageUrl of [
    "https://payments.example.test/checkout",
    "https://rzp.io.example.test/l/astronis",
    "http://rzp.io/l/astronis",
    "https://user@pages.razorpay.com/astronis",
    "not-a-url",
  ]) {
    assert.equal(getRazorpayPaymentPageUrl(paymentPageUrl, {
      nodeEnv: "production",
      vercelEnv: "production",
    }), null);
  }
});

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

test("trims surrounding whitespace from the Live key ID before checking its prefix", () => {
  assert.equal(isRazorpayConfigReady({
    ...credentials,
    mode: "live",
    livePaymentsEnabled: "true",
    keyId: " \t rzp_live_mock \r\n",
  }), true);
});

test("rejects a Live key ID whose exact prefix is obscured or has incorrect casing", () => {
  for (const keyId of ["\u200Brzp_live_mock", "RZP_LIVE_mock", "rzp_live"]) {
    assert.equal(isRazorpayConfigReady({
      ...credentials,
      mode: "live",
      livePaymentsEnabled: "true",
      keyId,
    }), false);
  }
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
    testModeSelected: false,
    liveModeSelected: false,
    modeValid: false,
    livePaymentsOptedIn: false,
    keyIdPresent: true,
    testKeyIdPrefixMatches: false,
    liveKeyIdPrefixMatches: true,
    keyIdPrefixMatchesMode: false,
    keySecretPresent: true,
    webhookSecretPresent: true,
    configured: false,
  });
});

test("distinguishes selected mode from the key ID prefix using booleans only", () => {
  const readiness = getRazorpayConfigReadiness({
    mode: "test",
    livePaymentsEnabled: "true",
    keyId: "rzp_live_mock",
    keySecret: credentials.keySecret,
    webhookSecret: credentials.webhookSecret,
  });

  assert.equal(readiness.testModeSelected, true);
  assert.equal(readiness.liveModeSelected, false);
  assert.equal(readiness.testKeyIdPrefixMatches, false);
  assert.equal(readiness.liveKeyIdPrefixMatches, true);
  assert.equal(readiness.keyIdPrefixMatchesMode, false);
  assert.equal(readiness.configured, false);
});

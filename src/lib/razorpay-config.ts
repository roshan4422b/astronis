type RazorpayConfigReadinessInput = {
  mode?: string;
  livePaymentsEnabled?: string;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
};

export function getRazorpayPaymentPageUrl(
  value: string | undefined,
  environment: { nodeEnv?: string; vercelEnv?: string },
) {
  const rawUrl = value?.trim();
  if (!rawUrl) return null;

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }

  if (url.username || url.password || url.hash || url.pathname === "/") return null;
  const hostname = url.hostname.toLowerCase();
  const approvedRazorpayHost = hostname === "rzp.io" || hostname.endsWith(".razorpay.com");
  const previewMock = environment.vercelEnv === "preview" && url.protocol === "https:";
  const localMock = environment.nodeEnv !== "production" && environment.vercelEnv !== "production" &&
    (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]") &&
    (url.protocol === "http:" || url.protocol === "https:");

  if (approvedRazorpayHost && url.protocol === "https:") return url.toString();
  if (previewMock || localMock) return url.toString();
  return null;
}

export function getRazorpayConfigReadiness({
  mode,
  livePaymentsEnabled,
  keyId,
  keySecret,
  webhookSecret,
}: RazorpayConfigReadinessInput) {
  const normalizedMode = mode?.trim().toLowerCase();
  const testModeSelected = normalizedMode === "test";
  const liveModeSelected = normalizedMode === "live";
  const modeValid = testModeSelected || liveModeSelected;
  const livePaymentsOptedIn = livePaymentsEnabled === "true";
  const expectedPrefix = testModeSelected
    ? "rzp_test_"
    : liveModeSelected
      ? "rzp_live_"
      : "";
  const keyIdPresent = Boolean(keyId.trim());
  const testKeyIdPrefixMatches = keyIdPresent && keyId.trim().startsWith("rzp_test_");
  const liveKeyIdPrefixMatches = keyIdPresent && keyId.trim().startsWith("rzp_live_");
  const keyIdPrefixMatchesMode = Boolean(expectedPrefix && keyId.trim().startsWith(expectedPrefix));
  const keySecretPresent = Boolean(keySecret.trim());
  const webhookSecretPresent = Boolean(webhookSecret.trim());
  const configured = Boolean(
    modeValid &&
    (normalizedMode !== "live" || livePaymentsOptedIn) &&
    keyIdPresent &&
    keyIdPrefixMatchesMode &&
    keySecretPresent &&
    webhookSecretPresent,
  );

  return {
    testModeSelected,
    liveModeSelected,
    modeValid,
    livePaymentsOptedIn,
    keyIdPresent,
    testKeyIdPrefixMatches,
    liveKeyIdPrefixMatches,
    keyIdPrefixMatchesMode,
    keySecretPresent,
    webhookSecretPresent,
    configured,
  };
}

export function isRazorpayConfigReady(input: RazorpayConfigReadinessInput) {
  return getRazorpayConfigReadiness(input).configured;
}

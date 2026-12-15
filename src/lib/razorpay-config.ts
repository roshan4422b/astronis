type RazorpayConfigReadinessInput = {
  mode?: string;
  livePaymentsEnabled?: string;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
};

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

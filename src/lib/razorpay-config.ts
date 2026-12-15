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
  const modeValid = normalizedMode === "test" || normalizedMode === "live";
  const livePaymentsOptedIn = livePaymentsEnabled === "true";
  const expectedPrefix = normalizedMode === "test"
    ? "rzp_test_"
    : normalizedMode === "live"
      ? "rzp_live_"
      : "";
  const keyIdPresent = Boolean(keyId.trim());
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
    modeValid,
    livePaymentsOptedIn,
    keyIdPresent,
    keyIdPrefixMatchesMode,
    keySecretPresent,
    webhookSecretPresent,
    configured,
  };
}

export function isRazorpayConfigReady(input: RazorpayConfigReadinessInput) {
  return getRazorpayConfigReadiness(input).configured;
}

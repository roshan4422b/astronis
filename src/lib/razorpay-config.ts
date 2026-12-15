type RazorpayConfigReadinessInput = {
  mode?: string;
  livePaymentsEnabled?: string;
  keyId: string;
  keySecret: string;
  webhookSecret: string;
};

export function isRazorpayConfigReady({
  mode,
  livePaymentsEnabled,
  keyId,
  keySecret,
  webhookSecret,
}: RazorpayConfigReadinessInput) {
  const normalizedMode = mode?.trim().toLowerCase();
  const expectedPrefix = normalizedMode === "test"
    ? "rzp_test_"
    : normalizedMode === "live" && livePaymentsEnabled === "true"
      ? "rzp_live_"
      : "";

  return Boolean(
    expectedPrefix &&
    keyId.trim().startsWith(expectedPrefix) &&
    keySecret.trim() &&
    webhookSecret.trim(),
  );
}

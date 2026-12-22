export type CookiePreferences = {
  necessary: boolean;
  functional: boolean;
  analytics: boolean;
  marketing: boolean;
};

export type ConsentRecord = CookiePreferences & {
  version: string;
  timestamp: number;
};

export const COOKIE_CONSENT_STORAGE_KEY = "astronis-cookie-consent";
export const COOKIE_CONSENT_VERSION = "2026.11.16";

export const defaultCookiePreferences: CookiePreferences = {
  necessary: true,
  functional: false,
  analytics: false,
  marketing: false,
};

export function normalizeCookiePreferences(
  value: Partial<CookiePreferences> | null | undefined,
): CookiePreferences {
  if (!value) {
    return { ...defaultCookiePreferences };
  }

  return {
    necessary: true,
    functional: Boolean(value.functional),
    analytics: Boolean(value.analytics),
    marketing: Boolean(value.marketing),
  };
}

export function parseCookieConsent(
  raw: string | null,
  now = Date.now(),
): ConsentRecord | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<ConsentRecord>;
    if (
      parsed?.version !== COOKIE_CONSENT_VERSION ||
      typeof parsed.timestamp !== "number" ||
      !Number.isFinite(parsed.timestamp) ||
      parsed.timestamp <= 0 ||
      parsed.timestamp > now ||
      parsed.necessary !== true ||
      typeof parsed.functional !== "boolean" ||
      typeof parsed.analytics !== "boolean" ||
      typeof parsed.marketing !== "boolean"
    ) {
      return null;
    }

    return {
      necessary: true,
      functional: parsed.functional,
      analytics: parsed.analytics,
      marketing: parsed.marketing,
      version: COOKIE_CONSENT_VERSION,
      timestamp: parsed.timestamp,
    };
  } catch {
    return null;
  }
}

export function createCookieConsent(
  preferences: CookiePreferences,
  timestamp = Date.now(),
): ConsentRecord {
  return {
    ...normalizeCookiePreferences(preferences),
    version: COOKIE_CONSENT_VERSION,
    timestamp,
  };
}

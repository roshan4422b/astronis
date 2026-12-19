"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  COOKIE_CONSENT_STORAGE_KEY,
  ConsentRecord,
  CookiePreferences,
  createCookieConsent,
  defaultCookiePreferences,
  normalizeCookiePreferences,
  parseCookieConsent,
} from "@/lib/cookie-consent";
import styles from "./cookie-consent.module.css";

type CookieCategory = "functional" | "analytics" | "marketing";

let fallbackConsent: string | null = null;

function getConsentSnapshot() {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
  } catch {
    return fallbackConsent;
  }
}

function getSavedConsent() {
  return parseCookieConsent(getConsentSnapshot());
}

function publishConsent(record: ConsentRecord | null) {
  if (typeof window === "undefined") {
    return;
  }

  const safeConsent = record ? { ...record, necessary: true } : null;
  (window as Window & {
    __astronisCookieConsent?: ConsentRecord | null;
  }).__astronisCookieConsent = safeConsent;
  window.dispatchEvent(
    new CustomEvent("astronis-cookie-consent-change", {
      detail: safeConsent,
    }),
  );
}

function persistConsent(nextPreferences: CookiePreferences) {
  const record = createCookieConsent(nextPreferences);
  fallbackConsent = JSON.stringify(record);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, fallbackConsent);
    } catch {
      // Keep the in-memory preference for this page session if storage is unavailable.
    }

    publishConsent(record);
  }
}

export default function CookieConsentManager() {
  const [bannerVisible, setBannerVisible] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [draftPreferences, setDraftPreferences] = useState<CookiePreferences>({ ...defaultCookiePreferences });

  useEffect(() => {
    const syncSavedConsent = () => {
      const savedConsent = getSavedConsent();
      setDraftPreferences(savedConsent ? normalizeCookiePreferences(savedConsent) : { ...defaultCookiePreferences });
      setBannerVisible(!savedConsent);
      publishConsent(savedConsent);
    };

    const openSettings = () => {
      const savedConsent = getSavedConsent();
      setDraftPreferences(savedConsent ? normalizeCookiePreferences(savedConsent) : { ...defaultCookiePreferences });
      setPanelOpen(true);
    };

    const onStorageChange = (event: StorageEvent) => {
      if (event.key === null || event.key === COOKIE_CONSENT_STORAGE_KEY) {
        syncSavedConsent();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && panelOpen) {
        setPanelOpen(false);
      }
    };

    syncSavedConsent();
    window.addEventListener("astronis-open-cookie-settings", openSettings);
    window.addEventListener("storage", onStorageChange);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("astronis-open-cookie-settings", openSettings);
      window.removeEventListener("storage", onStorageChange);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [panelOpen]);

  const savePreferences = (nextPreferences: CookiePreferences) => {
    persistConsent(nextPreferences);
    setDraftPreferences(nextPreferences);
    setPanelOpen(false);
    setBannerVisible(false);
  };

  const acceptAll = () => {
    const nextPreferences: CookiePreferences = {
      necessary: true,
      functional: true,
      analytics: true,
      marketing: true,
    };
    savePreferences(nextPreferences);
  };

  const rejectAll = () => {
    const nextPreferences: CookiePreferences = {
      necessary: true,
      functional: false,
      analytics: false,
      marketing: false,
    };
    savePreferences(nextPreferences);
  };

  const closePanel = () => {
    setPanelOpen(false);
  };

  const toggleCategory = (category: CookieCategory) => {
    setDraftPreferences((previous) => ({
      ...previous,
      [category]: !previous[category],
    }));
  };

  return (
    <>
      {(bannerVisible || panelOpen) && <div className={styles.overlay} aria-hidden="true" />}

      {bannerVisible && !panelOpen && (
        <aside
          className={styles.banner}
          aria-live="polite"
          role="dialog"
          aria-label="Cookie consent banner"
        >
          <div className={styles.bannerInner}>
            <div className={styles.brandMark} aria-hidden="true">
              <svg viewBox="0 0 88 104" role="img">
                <path d="M44 3 78 16v30c0 25-13 43-34 55C23 89 10 71 10 46V16Z" fill="none" stroke="currentColor" strokeWidth="5" />
                <path d="M44 14 68 23v23c0 18-9 32-24 41-15-9-24-23-24-41V23Z" fill="currentColor" opacity=".18" />
                <rect x="29" y="46" width="30" height="25" rx="4" fill="none" stroke="currentColor" strokeWidth="5" />
                <path d="M35 46v-8a9 9 0 0 1 18 0v8" fill="none" stroke="currentColor" strokeWidth="5" />
              </svg>
            </div>
            <div className={styles.copy}>
              <h2>Your Privacy Matters</h2>
              <p>
                At Astronis Global, we use cookies and similar technologies to ensure our website functions securely, enhance your browsing experience, understand website usage and improve our services.
              </p>
              <p>
                Strictly necessary cookies enable essential website functionality. With your consent, we may also use functional, analytics and other non-essential cookies.
              </p>
              <p>
                You can change or withdraw your consent at any time.
              </p>
              <p className={styles.links}>
                <Link href="/legal/cookie-policy">Cookie Policy</Link>
                <span aria-hidden="true">|</span>
                <Link href="/legal/privacy-policy">Privacy Policy</Link>
              </p>
            </div>

            <div className={styles.actions}>
              <button type="button" className={`${styles.button} ${styles.manage}`} onClick={() => setPanelOpen(true)}>
                Manage Cookies
              </button>
              <button type="button" className={`${styles.button} ${styles.manage}`} onClick={rejectAll}>
                Reject All
              </button>
              <button type="button" className={`${styles.button} ${styles.primary}`} onClick={acceptAll}>
                Accept All
              </button>
            </div>
          </div>
        </aside>
      )}

      {panelOpen && (
        <div className={styles.modalBackdrop} role="dialog" aria-modal="true" aria-labelledby="cookie-preferences-title">
          <div className={styles.modal}>
            <div className={styles.modalHeader}>
              <div>
                <p className={styles.modalEyebrow}>Cookie Preferences</p>
                <h2 id="cookie-preferences-title">Manage cookies</h2>
              </div>
              <button type="button" className={styles.closeButton} aria-label="Close cookie settings" onClick={closePanel}>
                ×
              </button>
            </div>

            <div className={styles.preferenceList}>
              <div className={styles.preferenceRow}>
                <div>
                  <h3>Strictly Necessary Cookies</h3>
                  <p>These cookies are essential for website security, core functionality, and proper operation.</p>
                </div>
                <span className={styles.status}>Always Active</span>
              </div>

              {(["functional", "analytics", "marketing"] as CookieCategory[]).map((category) => (
                <div className={styles.preferenceRow} key={category}>
                  <div>
                    <h3>
                      {category === "functional" && "Functional Cookies"}
                      {category === "analytics" && "Analytics and Performance Cookies"}
                      {category === "marketing" && "Marketing Cookies"}
                    </h3>
                    <p>
                      {category === "functional" && "These cookies help remember visitor preferences and improve the browsing experience."}
                      {category === "analytics" && "These cookies help us understand website traffic, visitor interactions, and website performance."}
                      {category === "marketing" && "These cookies may be used to measure advertising performance and deliver relevant content."}
                    </p>
                  </div>
                  <label className={styles.switch} aria-label={`Toggle ${category} cookies`}>
                    <input
                      type="checkbox"
                      checked={draftPreferences[category]}
                      onChange={() => toggleCategory(category)}
                    />
                    <span className={styles.slider} />
                  </label>
                </div>
              ))}
            </div>

            <div className={styles.modalActions}>
              <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={acceptAll}>
                Accept All
              </button>
              <button type="button" className={`${styles.button} ${styles.ghost}`} onClick={rejectAll}>
                Reject All
              </button>
              <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => savePreferences(draftPreferences)}>
                Save My Preferences
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

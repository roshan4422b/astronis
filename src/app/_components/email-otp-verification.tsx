"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import TurnstileWidget from "@/components/TurnstileWidget";
import Icon from "@/app/_components/icon";
import styles from "./email-otp-verification.module.css";

const TURNSTILE_TEST_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

function getVerificationScope(element: HTMLDivElement | null) {
  return element?.closest("form") ?? element?.closest<HTMLElement>('[role="dialog"]') ?? null;
}

export default function EmailOtpVerification({
  emailAddress,
  onCaptchaToken,
  onVerificationChange,
  resetKey = 0,
  captchaOptional = false,
  captchaDisplayOnly = false,
  honeypot = true,
  captchaStaticImage = false,
  compact = false,
  captchaMode = "visible",
  captchaPerRequest = false,
  captchaForOtp = true,
  resetCaptchaOnSubmit = true,
  captchaTestModeCheck = false,
  captchaTestMode,
  captchaTestModeWidget = false,
  sendOtpEndpoint = "/api/verification/send-enquiry-otp",
  verifyOtpEndpoint = "/api/verification/verify-otp",
  onCaptchaRequestReady,
}: {
  emailAddress?: string;
  onCaptchaToken?: (token: string) => void;
  onVerificationChange?: (verified: boolean) => void;
  resetKey?: number;
  captchaOptional?: boolean;
  captchaDisplayOnly?: boolean;
  honeypot?: boolean;
  captchaStaticImage?: boolean;
  compact?: boolean;
  captchaMode?: "visible" | "invisible";
  captchaPerRequest?: boolean;
  captchaForOtp?: boolean;
  resetCaptchaOnSubmit?: boolean;
  captchaTestModeCheck?: boolean;
  captchaTestMode?: boolean;
  captchaTestModeWidget?: boolean;
  sendOtpEndpoint?: string;
  verifyOtpEndpoint?: string;
  onCaptchaRequestReady?: (requestToken: (() => Promise<string>) | null) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const requestInFlight = useRef(false);
  const captchaRequest = useRef<(() => Promise<string>) | null>(null);
  const onVerificationChangeRef = useRef(onVerificationChange);
  const codeInputId = useId();
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [verificationToken, setVerificationToken] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(0);
  const cooldownLeft = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const requestCaptchaForOtp = captchaForOtp && (captchaMode === "invisible" || captchaPerRequest);
  const captchaRequiredForOtp = (captchaPerRequest || !captchaOptional) && !captchaDisplayOnly;
  const captchaTestModePending = captchaTestModeCheck && captchaTestMode === undefined;
  const captchaTestModeActive = captchaTestModeCheck && captchaTestMode === true;
  const activeCaptchaToken = captchaTestModeActive ? TURNSTILE_TEST_TOKEN : captchaToken;
  const captchaTokenMissing = captchaRequiredForOtp && !activeCaptchaToken;
  const updateCaptchaToken = useCallback((token: string) => {
    setCaptchaToken(token);
    if (token) setStatus("");
    onCaptchaToken?.(token);
  }, [onCaptchaToken]);
  useEffect(() => {
    if (captchaTestModeActive) updateCaptchaToken(TURNSTILE_TEST_TOKEN);
  }, [captchaTestModeActive, updateCaptchaToken]);
  const setCaptchaRequester = useCallback((requestToken: (() => Promise<string>) | null) => {
    captchaRequest.current = requestToken;
    onCaptchaRequestReady?.(requestToken);
  }, [onCaptchaRequestReady]);
  const requestCaptchaToken = useCallback(async () => {
    const requestToken = captchaRequest.current;
    if (!requestToken) throw new Error("Security verification is still loading. Please retry.");
    return requestToken();
  }, []);

  useEffect(() => {
    onVerificationChangeRef.current = onVerificationChange;
  }, [onVerificationChange]);

  useEffect(() => () => {
    if (captchaMode === "invisible") onVerificationChangeRef.current?.(false);
  }, [captchaMode]);

  useEffect(() => {
    if (!cooldownUntil) return;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= cooldownUntil) setCooldownUntil(0);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [cooldownUntil]);

  useEffect(() => {
    const form = getVerificationScope(container.current);
    const emailInput = form?.querySelector<HTMLInputElement>('input[type="email"]');
    if (!form) return;
    let captchaResetTimer: number | undefined;
    const resetVerification = () => {
      updateCaptchaToken("");
      setEmail("");
      setCode("");
      setVerificationToken("");
      onVerificationChange?.(false);
      setCodeSent(false);
      setStatus("");
      setCooldownUntil(0);
      setNow(0);
      setCaptchaReset((current) => current + 1);
    };
    const resetCaptchaAfterSubmit = () => {
      captchaResetTimer = window.setTimeout(() => {
        updateCaptchaToken("");
        setCaptchaReset((current) => current + 1);
        captchaResetTimer = undefined;
      }, 0);
    };
    form.addEventListener("reset", resetVerification);
    if (form instanceof HTMLFormElement && resetCaptchaOnSubmit && captchaMode !== "invisible" && !captchaPerRequest) {
      form.addEventListener("submit", resetCaptchaAfterSubmit);
    }
    if (!emailInput) return () => {
      if (captchaResetTimer !== undefined) window.clearTimeout(captchaResetTimer);
      form.removeEventListener("reset", resetVerification);
      if (form instanceof HTMLFormElement && resetCaptchaOnSubmit && captchaMode !== "invisible" && !captchaPerRequest) {
        form.removeEventListener("submit", resetCaptchaAfterSubmit);
      }
    };
    const clearProofWhenEmailChanges = () => {
      if (emailInput.value.trim().toLowerCase() !== email) {
        setVerificationToken("");
        onVerificationChange?.(false);
        setCodeSent(false);
        setCode("");
        setEmail("");
      }
    };
    emailInput.addEventListener("input", clearProofWhenEmailChanges);
    return () => {
      if (captchaResetTimer !== undefined) window.clearTimeout(captchaResetTimer);
      form.removeEventListener("reset", resetVerification);
      if (form instanceof HTMLFormElement && resetCaptchaOnSubmit && captchaMode !== "invisible" && !captchaPerRequest) {
        form.removeEventListener("submit", resetCaptchaAfterSubmit);
      }
      emailInput.removeEventListener("input", clearProofWhenEmailChanges);
    };
  }, [captchaMode, captchaPerRequest, email, onVerificationChange, resetCaptchaOnSubmit, updateCaptchaToken]);

  async function sendCode() {
    if (requestInFlight.current) return;
    try {
      const form = getVerificationScope(container.current);
      const emailInput = form?.querySelector<HTMLInputElement>('input[type="email"]');
      const nextEmail = emailAddress?.trim().toLowerCase() ?? emailInput?.value.trim().toLowerCase() ?? "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
        setStatus("Enter a valid email address before requesting a verification code.");
        emailInput?.focus();
        return;
      }
      requestInFlight.current = true;
      setBusy(true);
      setStatus("");
      setEmail(nextEmail);
      const website = getVerificationScope(container.current)
        ?.querySelector<HTMLInputElement>('input[name="website"]')?.value ?? "";
      let result: { message?: string; retryAfter?: number; retryable?: boolean } = {};
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const captcha = captchaTestModeActive
          ? TURNSTILE_TEST_TOKEN
          : requestCaptchaForOtp ? await requestCaptchaToken() : undefined;
        const response = requestCaptchaForOtp
          ? await fetch(new URL(sendOtpEndpoint, window.location.origin), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email: nextEmail, captchaToken: captcha, website }),
            })
          : await fetch(new URL("/api/verification/send-enquiry-otp", window.location.origin), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email: nextEmail, website }),
            });
        result = await response.json() as typeof result;
        if (!response.ok && result.retryable && attempt === 0) continue;
        if (!response.ok) throw new Error(result.message || "We could not send your verification code.");
        break;
      }
      setCodeSent(true);
      setVerificationToken("");
      onVerificationChange?.(false);
      setStatus(result.message || "A verification code has been sent.");
      setNow(Date.now());
      setCooldownUntil(Date.now() + (result.retryAfter ?? 60) * 1000);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "We could not send your verification code.");
    } finally {
      requestInFlight.current = false;
      setBusy(false);
      if (requestCaptchaForOtp) {
        updateCaptchaToken("");
        setCaptchaReset((current) => current + 1);
      }
    }
  }

  async function verifyCode() {
    if (requestInFlight.current) return;
    if (!email || !/^\d{6}$/.test(code)) {
      setStatus("Enter the 6-digit code sent to your email address.");
      return;
    }
    requestInFlight.current = true;
    setBusy(true);
    setStatus("");
    try {
      const website = getVerificationScope(container.current)
        ?.querySelector<HTMLInputElement>('input[name="website"]')?.value ?? "";
      let result: { message?: string; verificationToken?: string; retryable?: boolean } = {};
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const captcha = captchaTestModeActive
          ? TURNSTILE_TEST_TOKEN
          : requestCaptchaForOtp ? await requestCaptchaToken() : undefined;
        const response = requestCaptchaForOtp
          ? await fetch(new URL(verifyOtpEndpoint, window.location.origin), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email, code, captchaToken: captcha, website }),
            })
          : await fetch(new URL("/api/verification/verify-otp", window.location.origin), {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ email, code, website }),
            });
        result = await response.json() as typeof result;
        if (!response.ok && result.retryable && attempt === 0) continue;
        if (!response.ok || !result.verificationToken) {
          throw new Error(result.message || "We could not verify that code.");
        }
        break;
      }
      if (!result.verificationToken) throw new Error("We could not verify that code.");
      setVerificationToken(result.verificationToken);
      onVerificationChange?.(true);
      setStatus(result.message || "Your email address is verified.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "We could not verify that code.");
    } finally {
      requestInFlight.current = false;
      setBusy(false);
      if (requestCaptchaForOtp) {
        updateCaptchaToken("");
        setCaptchaReset((current) => current + 1);
      }
    }
  }

  return (
    <section className={`${styles.panel} ${compact ? styles.compact : ""}`} aria-label="Email verification">
      <p className={styles.heading}>Verify your email to continue</p>
      <div ref={container} />
      <div className={styles.actions}>
        {!captchaDisplayOnly && (captchaStaticImage ? (
          <>
            <div className={styles.captchaStaticImage}>
              <Image src="/images/captcha-success-static.png" alt="" width={375} height={82} />
              <span className={styles.srOnly}>CAPTCHA verification is performed securely when you submit.</span>
            </div>
            <div className={styles.captchaRuntime}>
              {captchaTestModeCheck ? (
                captchaTestModePending ? null : (
                  <TurnstileWidget
                    onToken={updateCaptchaToken}
                    onError={setStatus}
                    resetKey={resetKey + captchaReset}
                    mode={captchaMode}
                    autoRecover={captchaPerRequest}
                    onReady={setCaptchaRequester}
                    testMode={captchaTestModeActive}
                  />
                )
              ) : (
                <TurnstileWidget
                  onToken={updateCaptchaToken}
                  onError={setStatus}
                  resetKey={resetKey + captchaReset}
                  mode={captchaMode}
                  autoRecover={captchaPerRequest}
                  onReady={setCaptchaRequester}
                />
              )}
            </div>
          </>
        ) : captchaTestModeCheck ? (
          captchaTestModePending ? (
            <p className={styles.captchaTestMode} role="status">Checking CAPTCHA environment…</p>
          ) : captchaTestModeActive ? (
            captchaTestModeWidget ? (
              <div className={styles.captchaTestWidget}>
                <div className={styles.captchaTestMode} role="note">
                  <strong>CAPTCHA test mode</strong>
                  <span>Cloudflare’s official test keys are active in Development and Preview.</span>
                </div>
                <TurnstileWidget
                  onToken={updateCaptchaToken}
                  onError={setStatus}
                  resetKey={resetKey + captchaReset}
                  mode={captchaMode}
                  autoRecover={captchaPerRequest}
                  onReady={setCaptchaRequester}
                  testMode
                />
              </div>
            ) : (
              <div className={styles.captchaTestMode} role="note">
                <strong>CAPTCHA test mode</strong>
                <span>Cloudflare’s official test token is used for local and Preview testing only.</span>
              </div>
            )
          ) : (
            <TurnstileWidget
              onToken={updateCaptchaToken}
              onError={setStatus}
              resetKey={resetKey + captchaReset}
              mode={captchaMode}
              autoRecover={captchaPerRequest}
              onReady={setCaptchaRequester}
            />
          )
        ) : (
          <TurnstileWidget
            onToken={updateCaptchaToken}
            onError={setStatus}
            resetKey={resetKey + captchaReset}
            mode={captchaMode}
            autoRecover={captchaPerRequest}
            onReady={setCaptchaRequester}
          />
        ))}
        <button type="button" className={styles.secondary} onClick={sendCode} disabled={busy || cooldownLeft > 0 || (captchaTokenMissing && captchaMode !== "invisible")}>
          {busy ? "Please wait..." : codeSent ? cooldownLeft ? `Resend in ${cooldownLeft}s` : "Resend code" : "Send email code"}
        </button>
        {codeSent && !verificationToken && (
          <div className={styles.codeRow}>
            <label className={styles.srOnly} htmlFor={codeInputId}>6-digit email verification code</label>
            <input
              id={codeInputId}
              className={styles.code}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="6-digit code"
            />
            <button type="button" className={styles.secondary} onClick={verifyCode} disabled={busy || code.length !== 6}>
              Verify OTP
            </button>
          </div>
        )}
      </div>
      {verificationToken ? <span className={styles.verifiedTick} role="status" aria-label="Email verified"><Icon name="check" /></span> : status && <p className={styles.status} role="status" aria-live="polite">{status}</p>}
      {honeypot && <input className={styles.honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />}
      {!captchaDisplayOnly && <input type="hidden" name="captchaToken" value={activeCaptchaToken} readOnly />}
      <input type="hidden" name="emailVerificationToken" value={verificationToken} readOnly />
    </section>
  );
}

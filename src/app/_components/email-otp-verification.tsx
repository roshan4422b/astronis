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
const GENERIC_VERIFICATION_ERROR = "Something went wrong, please try again in a moment.";
const CAPTCHA_TOKEN_MAX_AGE_MS = 4 * 60 * 1000;
type CaptchaRequester = () => Promise<string>;
type CaptchaReadyWaiter = (requester: CaptchaRequester) => void;
type CachedCaptchaToken = { value: string; expiresAt: number };

function getVerificationScope(element: HTMLDivElement | null) {
  return element?.closest("form") ?? element?.closest<HTMLElement>('[role="dialog"]') ?? null;
}

export default function EmailOtpVerification({
  emailAddress,
  onVerificationChange,
  resetKey = 0,
  honeypot = true,
  captchaStaticImage = false,
  compact = false,
  captchaMode = "visible",
  captchaPerRequest = false,
  resetCaptchaOnSubmit = true,
  captchaTestModeCheck = false,
  captchaTestMode,
  captchaTestModeWidget = false,
  sendOtpEndpoint = "/api/verification/send-enquiry-otp",
  verifyOtpEndpoint = "/api/verification/verify-otp",
  onCaptchaRequestReady,
}: {
  emailAddress?: string;
  onVerificationChange?: (verified: boolean) => void;
  resetKey?: number;
  honeypot?: boolean;
  captchaStaticImage?: boolean;
  compact?: boolean;
  captchaMode?: "visible" | "invisible";
  captchaPerRequest?: boolean;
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
  const captchaRequest = useRef<CaptchaRequester | null>(null);
  const captchaReadyWaiters = useRef<CaptchaReadyWaiter[]>([]);
  const captchaTokenRef = useRef<CachedCaptchaToken | null>(null);
  const onVerificationChangeRef = useRef(onVerificationChange);
  const humanVerificationInput = useRef<HTMLInputElement>(null);
  const codeInputId = useId();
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
  const captchaTestModePending = captchaTestModeCheck && captchaTestMode === undefined;
  const captchaTestModeActive = captchaTestModeCheck && captchaTestMode === true;
  const captureCaptchaToken = useCallback((token: string | null) => {
    captchaTokenRef.current = token
      ? { value: token, expiresAt: Date.now() + CAPTCHA_TOKEN_MAX_AGE_MS }
      : null;
  }, []);
  useEffect(() => {
    if (captchaTestModeActive) {
      const input = container.current?.closest("form")
        ?.querySelector<HTMLInputElement>('input[name="captchaToken"]')
        ?? container.current?.closest<HTMLElement>('[role="dialog"]')
          ?.querySelector<HTMLInputElement>('input[name="captchaToken"]');
      if (input) input.value = TURNSTILE_TEST_TOKEN;
    }
  }, [captchaTestModeActive]);
  const setCaptchaRequester = useCallback((requestToken: (() => Promise<string>) | null) => {
    captchaRequest.current = requestToken;
    onCaptchaRequestReady?.(requestToken);
    if (requestToken) {
      captchaReadyWaiters.current.splice(0).forEach((resolve) => resolve(requestToken));
    }
  }, [onCaptchaRequestReady]);
  const waitForCaptchaRequester = useCallback((deadline: number) => {
    if (captchaRequest.current) return Promise.resolve(captchaRequest.current);
    const remaining = deadline - Date.now();
    if (remaining <= 0) return Promise.reject(new Error(GENERIC_VERIFICATION_ERROR));
    return new Promise<CaptchaRequester>((resolve, reject) => {
      let timer = 0;
      const waiter: CaptchaReadyWaiter = (requester) => {
        window.clearTimeout(timer);
        captchaReadyWaiters.current = captchaReadyWaiters.current.filter((item) => item !== waiter);
        resolve(requester);
      };
      timer = window.setTimeout(() => {
        captchaReadyWaiters.current = captchaReadyWaiters.current.filter((item) => item !== waiter);
        reject(new Error(GENERIC_VERIFICATION_ERROR));
      }, remaining);
      captchaReadyWaiters.current.push(waiter);
    });
  }, []);
  const resetCaptcha = useCallback(() => {
    captchaRequest.current = null;
    captchaTokenRef.current = null;
    onCaptchaRequestReady?.(null);
    const input = getVerificationScope(container.current)
      ?.querySelector<HTMLInputElement>('input[name="captchaToken"]');
    if (input) input.value = "";
    setCaptchaReset((current) => current + 1);
  }, [onCaptchaRequestReady]);
  const resetCaptchaAndWait = useCallback((deadline: number) => {
    resetCaptcha();
    return waitForCaptchaRequester(deadline);
  }, [resetCaptcha, waitForCaptchaRequester]);
  const requestCaptchaToken = useCallback(async () => {
    if (captchaTestModeActive) return TURNSTILE_TEST_TOKEN;
    const deadline = Date.now() + 8000;
    const cachedToken = captchaTokenRef.current;
    if (cachedToken && cachedToken.expiresAt > Date.now() + 5000) return cachedToken.value;
    if (cachedToken) await resetCaptchaAndWait(deadline);
    for (let attempt = 0; attempt < 2 && Date.now() < deadline; attempt += 1) {
      const requestToken = await waitForCaptchaRequester(deadline);
      const remaining = Math.max(0, deadline - Date.now());
      try {
        const token = await new Promise<string>((resolve, reject) => {
          const timer = window.setTimeout(
            () => reject(new Error(GENERIC_VERIFICATION_ERROR)),
            remaining,
          );
          void requestToken().then(
            (token) => {
              window.clearTimeout(timer);
              resolve(token);
            },
            () => {
              window.clearTimeout(timer);
              reject(new Error(GENERIC_VERIFICATION_ERROR));
            },
          );
        });
        const capturedToken = captchaTokenRef.current;
        if (
          !token.trim() ||
          !capturedToken ||
          capturedToken.value !== token ||
          capturedToken.expiresAt <= Date.now()
        ) {
          throw new Error(GENERIC_VERIFICATION_ERROR);
        }
        return token;
      } catch {
        if (attempt === 1 || Date.now() >= deadline) break;
        await resetCaptchaAndWait(deadline);
      }
    }
    throw new Error(GENERIC_VERIFICATION_ERROR);
  }, [captchaTestModeActive, resetCaptchaAndWait, waitForCaptchaRequester]);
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
    const requestFreshCaptcha = (event: Event) => {
      const detail = (event as CustomEvent<{
        resolve: (token: string) => void;
        reject: (error: Error) => void;
        fresh?: boolean;
      }>).detail;
      if (!detail) return;
      void (async () => {
        if (detail.fresh) await resetCaptchaAndWait(Date.now() + 8000);
        detail.resolve(await requestCaptchaToken());
      })().catch(detail.reject);
    };
    const resetVerification = () => {
      if (humanVerificationInput.current) humanVerificationInput.current.value = "";
      setEmail("");
      setCode("");
      setVerificationToken("");
      onVerificationChange?.(false);
      setCodeSent(false);
      setStatus("");
      setCooldownUntil(0);
      setNow(0);
      resetCaptcha();
    };
    const resetCaptchaAfterSubmit = () => {
      captchaResetTimer = window.setTimeout(() => {
        resetCaptcha();
        captchaResetTimer = undefined;
      }, 0);
    };
    form.addEventListener("reset", resetVerification);
    form.addEventListener("astronis:request-turnstile-token", requestFreshCaptcha);
    if (form instanceof HTMLFormElement && resetCaptchaOnSubmit && captchaMode !== "invisible" && !captchaPerRequest) {
      form.addEventListener("submit", resetCaptchaAfterSubmit);
    }
    if (!emailInput) return () => {
      if (captchaResetTimer !== undefined) window.clearTimeout(captchaResetTimer);
      form.removeEventListener("reset", resetVerification);
      form.removeEventListener("astronis:request-turnstile-token", requestFreshCaptcha);
      if (form instanceof HTMLFormElement && resetCaptchaOnSubmit && captchaMode !== "invisible" && !captchaPerRequest) {
        form.removeEventListener("submit", resetCaptchaAfterSubmit);
      }
    };
    const clearProofWhenEmailChanges = () => {
      if (emailInput.value.trim().toLowerCase() !== email) {
        setVerificationToken("");
        if (humanVerificationInput.current) humanVerificationInput.current.value = "";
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
      form.removeEventListener("astronis:request-turnstile-token", requestFreshCaptcha);
      if (form instanceof HTMLFormElement && resetCaptchaOnSubmit && captchaMode !== "invisible" && !captchaPerRequest) {
        form.removeEventListener("submit", resetCaptchaAfterSubmit);
      }
      emailInput.removeEventListener("input", clearProofWhenEmailChanges);
    };
  }, [captchaMode, captchaPerRequest, email, onVerificationChange, requestCaptchaToken, resetCaptcha, resetCaptchaAndWait, resetCaptchaOnSubmit]);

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
      let requestHumanVerificationToken = humanVerificationInput.current?.value ?? "";
      let result: { message?: string; retryAfter?: number; retryable?: boolean; code?: string; humanVerificationToken?: string } = {};
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (attempt > 0) {
          await resetCaptchaAndWait(Date.now() + 8000);
        }
        const captcha = requestHumanVerificationToken
          ? ""
          : await requestCaptchaToken();
        const response = await fetch(new URL(sendOtpEndpoint, window.location.origin), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: nextEmail,
            captchaToken: captcha,
            humanVerificationToken: requestHumanVerificationToken,
            website,
          }),
        });
        result = await response.json() as typeof result;
        if (result.humanVerificationToken && humanVerificationInput.current) {
          humanVerificationInput.current.value = result.humanVerificationToken;
        }
        if (!response.ok && result.code === "otp_cooldown") {
          setCodeSent(true);
          setNow(Date.now());
          setCooldownUntil(Date.now() + (result.retryAfter ?? 60) * 1000);
          setStatus(result.message || "A verification code has already been sent.");
          return;
        }
        if (!response.ok && result.code === "captcha_missing_token" && attempt === 0) {
          requestHumanVerificationToken = "";
          if (humanVerificationInput.current) humanVerificationInput.current.value = "";
          continue;
        }
        if (!response.ok && result.retryable && attempt === 0) continue;
        if (!response.ok) {
          throw new Error(result.code?.startsWith("captcha_")
            ? GENERIC_VERIFICATION_ERROR
            : result.message || "We could not send your verification code.");
        }
        break;
      }
      if (!result.humanVerificationToken) throw new Error(GENERIC_VERIFICATION_ERROR);
      if (humanVerificationInput.current) {
        humanVerificationInput.current.value = result.humanVerificationToken;
      }
      setCodeSent(true);
      setVerificationToken("");
      onVerificationChange?.(false);
      setStatus(result.message || "A verification code has been sent.");
      setNow(Date.now());
      setCooldownUntil(Date.now() + (result.retryAfter ?? 60) * 1000);
    } catch (error) {
      const message = error instanceof Error ? error.message : "We could not send your verification code.";
      setStatus(/captcha|security verification/i.test(message) ? GENERIC_VERIFICATION_ERROR : message);
    } finally {
      requestInFlight.current = false;
      setBusy(false);
      resetCaptcha();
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
      let humanToken = humanVerificationInput.current?.value ?? "";
      let result: {
        message?: string;
        verificationToken?: string;
        humanVerificationToken?: string;
        retryable?: boolean;
        code?: string;
      } = {};
      for (let attempt = 0; attempt < 2; attempt += 1) {
        if (!humanToken) {
          const captcha = await requestCaptchaToken();
          const refresh = await fetch(new URL("/api/verification/refresh-human-proof", window.location.origin), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email, captchaToken: captcha, website }),
          });
          const refreshed = await refresh.json() as { humanVerificationToken?: string; message?: string; code?: string; retryable?: boolean };
          if (!refresh.ok || !refreshed.humanVerificationToken) {
            if (refreshed.retryable && attempt === 0) continue;
            throw new Error(refreshed.code?.startsWith("captcha_") ? GENERIC_VERIFICATION_ERROR : refreshed.message || GENERIC_VERIFICATION_ERROR);
          }
          humanToken = refreshed.humanVerificationToken;
          if (humanVerificationInput.current) humanVerificationInput.current.value = humanToken;
        }
        const response = await fetch(new URL(verifyOtpEndpoint, window.location.origin), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, code, humanVerificationToken: humanToken, website }),
        });
        result = await response.json() as typeof result;
        if (
          !response.ok &&
          attempt === 0 &&
          ((result.retryable && result.code === "captcha_timeout_or_duplicate") ||
            result.code === "human_proof_expired")
        ) {
          humanToken = "";
          if (result.code === "human_proof_expired") {
            await resetCaptchaAndWait(Date.now() + 8000);
          }
          continue;
        }
        if (!response.ok || !result.verificationToken) {
          throw new Error(result.code?.startsWith("captcha_")
            ? GENERIC_VERIFICATION_ERROR
            : result.message || "We could not verify that code.");
        }
        break;
      }
      if (!result.verificationToken) throw new Error("We could not verify that code.");
      setVerificationToken(result.verificationToken);
      if (humanVerificationInput.current && result.humanVerificationToken) {
        humanVerificationInput.current.value = result.humanVerificationToken;
      }
      onVerificationChange?.(true);
      setStatus(result.message || "Your email address is verified.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "We could not verify that code.";
      setStatus(/captcha|security verification/i.test(message) ? GENERIC_VERIFICATION_ERROR : message);
    } finally {
      requestInFlight.current = false;
      setBusy(false);
      resetCaptcha();
    }
  }

  return (
    <section className={`${styles.panel} ${compact ? styles.compact : ""}`} aria-label="Email verification">
      <p className={styles.heading}>Verify your email to continue</p>
      <div ref={container} />
      <div className={styles.actions}>
        {captchaStaticImage ? (
          <>
            <div className={styles.captchaStaticImage}>
              <Image src="/images/captcha-success-static.png" alt="" width={375} height={82} />
              <span className={styles.srOnly}>CAPTCHA verification is performed securely when you submit.</span>
            </div>
            <div className={styles.captchaRuntime}>
              {captchaTestModeCheck ? (
                captchaTestModePending ? null : (
                  <TurnstileWidget
                    resetKey={resetKey + captchaReset}
                    mode={captchaMode}
                    autoRecover={captchaPerRequest}
                    onReady={setCaptchaRequester}
                    onToken={captureCaptchaToken}
                    testMode={captchaTestModeActive}
                  />
                )
              ) : (
                <TurnstileWidget
                  resetKey={resetKey + captchaReset}
                  mode={captchaMode}
                  autoRecover={captchaPerRequest}
                  onReady={setCaptchaRequester}
                  onToken={captureCaptchaToken}
                />
              )}
            </div>
          </>
        ) : captchaTestModeCheck ? (
          captchaTestModePending ? (
            null
          ) : captchaTestModeActive ? (
            captchaTestModeWidget ? (
              <div className={styles.captchaTestWidget}>
                <div className={styles.captchaTestMode} role="note">
                  <strong>CAPTCHA test mode</strong>
                  <span>Cloudflare’s official test keys are active in Development and Preview.</span>
                </div>
                <TurnstileWidget
                  resetKey={resetKey + captchaReset}
                  mode={captchaMode}
                  autoRecover={captchaPerRequest}
                  onReady={setCaptchaRequester}
                  onToken={captureCaptchaToken}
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
              resetKey={resetKey + captchaReset}
              mode={captchaMode}
              autoRecover={captchaPerRequest}
              onReady={setCaptchaRequester}
              onToken={captureCaptchaToken}
            />
          )
        ) : (
          <TurnstileWidget
            resetKey={resetKey + captchaReset}
            mode={captchaMode}
            autoRecover={captchaPerRequest}
            onReady={setCaptchaRequester}
            onToken={captureCaptchaToken}
          />
        )}
        <button type="button" className={styles.secondary} onClick={sendCode} disabled={busy || cooldownLeft > 0}>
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
      <input type="hidden" name="captchaToken" defaultValue="" />
      <input ref={humanVerificationInput} type="hidden" name="humanVerificationToken" defaultValue="" />
      <input type="hidden" name="emailVerificationToken" value={verificationToken} readOnly />
    </section>
  );
}

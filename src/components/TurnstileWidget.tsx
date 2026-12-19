"use client";
import Script from "next/script";
import { useCallback, useEffect, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      execute: (id?: string) => void;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
  }
}

type Props = {
  onToken: (token: string) => void;
  onError?: (message: string) => void;
  resetKey?: number;
  mode?: "visible" | "invisible";
  onReady?: (requestToken: (() => Promise<string>) | null) => void;
  autoRecover?: boolean;
  testMode?: boolean;
};

type PendingToken = {
  promise: Promise<string>;
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  timeout: number;
};

export default function TurnstileWidget({
  onToken,
  onError,
  resetKey = 0,
  mode = "visible",
  onReady,
  autoRecover = false,
  testMode = false,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const idRef = useRef<string | null>(null);
  const cb = useRef(onToken);
  const readyCb = useRef(onReady);
  const pendingRef = useRef<PendingToken | null>(null);
  const automaticRecoveries = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const siteKey = testMode
    ? "1x00000000000000000000AA"
    : process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const isConfigured = Boolean(siteKey && siteKey !== "your-turnstile-site-key");

  useEffect(() => {
    cb.current = onToken;
  }, [onToken]);

  useEffect(() => {
    readyCb.current = onReady;
  }, [onReady]);

  const rejectPending = useCallback((error: Error) => {
    const pending = pendingRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timeout);
    pendingRef.current = null;
    pending.reject(error);
  }, []);

  const requestToken = useCallback(() => {
    if (pendingRef.current) return pendingRef.current.promise;
    const widgetId = idRef.current;
    if (!widgetId || !window.turnstile) {
      return Promise.reject(new Error("Security verification is still loading. Please retry."));
    }

    let resolveToken!: (token: string) => void;
    let rejectToken!: (error: Error) => void;
    const promise = new Promise<string>((resolve, reject) => {
      resolveToken = resolve;
      rejectToken = reject;
    });
    const timeout = window.setTimeout(() => {
      rejectPending(new Error("Security verification is taking too long. Please retry."));
      if (idRef.current) window.turnstile?.reset(idRef.current);
    }, 20_000);
    pendingRef.current = { promise, resolve: resolveToken, reject: rejectToken, timeout };
    try {
      if (mode === "invisible") {
        window.turnstile.execute(widgetId);
      } else {
        cb.current("");
        window.turnstile.reset(widgetId);
      }
    } catch {
      rejectPending(new Error("Security verification could not start. Please retry."));
    }
    return promise;
  }, [mode, rejectPending]);

  const reportError = useCallback((message: string) => {
    cb.current("");
    rejectPending(new Error(message));
    onError?.(message);
  }, [onError, rejectPending]);

  const mount = useCallback(() => {
    if (!isConfigured || !siteKey || !ref.current || !window.turnstile || idRef.current) return;
    idRef.current = window.turnstile.render(ref.current, {
      sitekey: siteKey,
      ...(mode === "invisible"
        ? { execution: "execute", appearance: "interaction-only" }
        : {}),
      callback: (token: string) => {
        automaticRecoveries.current = 0;
        if (retryTimer.current !== null) {
          window.clearTimeout(retryTimer.current);
          retryTimer.current = null;
        }
        cb.current(token);
        const pending = pendingRef.current;
        if (pending) {
          window.clearTimeout(pending.timeout);
          pendingRef.current = null;
          pending.resolve(token);
          if (mode === "invisible") {
            window.setTimeout(() => {
              if (idRef.current) window.turnstile?.reset(idRef.current);
            }, 0);
          }
        }
      },
      "expired-callback": () => {
        if (autoRecover) cb.current("");
        else reportError("The CAPTCHA expired. Please try again.");
        window.turnstile?.reset(idRef.current ?? undefined);
      },
      "error-callback": (errorCode: unknown) => {
        console.warn("[turnstile] Widget reported an error.", {
          errorCode: String(errorCode).slice(0, 32),
        });
        if (String(errorCode) === "110200") {
          reportError(
            `CAPTCHA is not enabled for ${window.location.hostname}. Add this hostname to the Turnstile widget's allowed hostnames.`,
          );
          return true;
        }
        const errorFamily = Math.floor(Number(errorCode) / 1000);
        if (autoRecover && [100, 300, 600].includes(errorFamily)) {
          if (automaticRecoveries.current >= 2 || retryTimer.current !== null) {
            if (automaticRecoveries.current >= 2) {
              reportError("Security verification is temporarily unavailable. Please retry.");
            }
            return true;
          }
          automaticRecoveries.current += 1;
          retryTimer.current = window.setTimeout(() => {
            retryTimer.current = null;
            if (idRef.current) window.turnstile?.reset(idRef.current);
          }, 750 * automaticRecoveries.current);
          return true;
        }
        reportError("Security verification failed. Please try again.");
        return autoRecover;
      },
      retry: autoRecover ? "never" : "auto",
    });
    readyCb.current?.(requestToken);
  }, [autoRecover, isConfigured, mode, reportError, requestToken, siteKey]);

  useEffect(() => {
    mount();
    return () => {
      if (retryTimer.current !== null) {
        window.clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
      rejectPending(new Error("Security verification was interrupted. Please retry."));
      readyCb.current?.(null);
      if (idRef.current) window.turnstile?.remove(idRef.current);
      idRef.current = null;
    };
  }, [mount, rejectPending]);

  useEffect(() => {
    if (resetKey && idRef.current) {
      window.turnstile?.reset(idRef.current);
      cb.current("");
    }
  }, [resetKey]);

  return (
    <>
      {isConfigured ? (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={mount}
          onError={() => reportError("Cloudflare Turnstile could not load. Please retry.")}
        />
      ) : (
        <p role="alert">Security verification is temporarily unavailable.</p>
      )}
      <div ref={ref} />
    </>
  );
}

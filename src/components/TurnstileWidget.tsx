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
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const idRef = useRef<string | null>(null);
  const cb = useRef(onToken);
  const readyCb = useRef(onReady);
  const pendingRef = useRef<PendingToken | null>(null);
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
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
    if (mode !== "invisible") return Promise.reject(new Error("CAPTCHA token requests are unavailable."));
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
      window.turnstile.execute(widgetId);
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
        cb.current(token);
        const pending = pendingRef.current;
        if (pending) {
          window.clearTimeout(pending.timeout);
          pendingRef.current = null;
          pending.resolve(token);
          window.setTimeout(() => {
            if (idRef.current) window.turnstile?.reset(idRef.current);
          }, 0);
        }
      },
      "expired-callback": () => {
        reportError("The CAPTCHA expired. Please try again.");
        window.turnstile?.reset(idRef.current ?? undefined);
      },
      "error-callback": (errorCode: unknown) => {
        if (String(errorCode) === "110200") {
          reportError(
            `CAPTCHA is not enabled for ${window.location.hostname}. Add this hostname to the Turnstile widget's allowed hostnames.`,
          );
          return;
        }
        reportError("Security verification failed. Please try again.");
      },
    });
    if (mode === "invisible") readyCb.current?.(requestToken);
  }, [isConfigured, mode, reportError, requestToken, siteKey]);

  useEffect(() => {
    mount();
    return () => {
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
        />
      ) : (
        <p role="alert">Security verification is temporarily unavailable.</p>
      )}
      <div ref={ref} />
    </>
  );
}

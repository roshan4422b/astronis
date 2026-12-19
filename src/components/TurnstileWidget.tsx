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
  resetKey = 0,
  mode = "visible",
  onReady,
  autoRecover = false,
  testMode = false,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const idRef = useRef<string | null>(null);
  const readyCb = useRef(onReady);
  const pendingRef = useRef<PendingToken | null>(null);
  const automaticRecoveries = useRef(0);
  const retryTimer = useRef<number | null>(null);
  const siteKey = testMode
    ? "1x00000000000000000000AA"
    : process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const isConfigured = Boolean(siteKey && siteKey !== "your-turnstile-site-key");

  useEffect(() => {
    readyCb.current = onReady;
  }, [onReady]);

  const tokenInput = useCallback(() => {
    const root = ref.current?.closest("form")
      ?? ref.current?.closest<HTMLElement>('[role="dialog"]');
    return root?.querySelector<HTMLInputElement>('input[name="captchaToken"]') ?? null;
  }, []);

  const setFormToken = useCallback((token: string) => {
    const input = tokenInput();
    if (input) input.value = token;
  }, [tokenInput]);

  const rejectPending = useCallback((error: Error) => {
    const pending = pendingRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timeout);
    pendingRef.current = null;
    pending.reject(error);
  }, []);

  const requestToken = useCallback(() => {
    if (pendingRef.current) return pendingRef.current.promise;
    const currentToken = tokenInput()?.value ?? "";
    if (currentToken) return Promise.resolve(currentToken);
    const widgetId = idRef.current;
    if (!widgetId || !window.turnstile) {
      return Promise.reject(new Error("Something went wrong, please try again in a moment."));
    }

    let resolveToken!: (token: string) => void;
    let rejectToken!: (error: Error) => void;
    const promise = new Promise<string>((resolve, reject) => {
      resolveToken = resolve;
      rejectToken = reject;
    });
    const timeout = window.setTimeout(() => {
      rejectPending(new Error("Something went wrong, please try again in a moment."));
      if (idRef.current) window.turnstile?.reset(idRef.current);
    }, 8000);
    pendingRef.current = { promise, resolve: resolveToken, reject: rejectToken, timeout };
    try {
      if (mode === "invisible") {
        window.turnstile.execute(widgetId);
      } else {
        setFormToken("");
        window.turnstile.reset(widgetId);
      }
    } catch {
      rejectPending(new Error("Something went wrong, please try again in a moment."));
    }
    return promise;
  }, [mode, rejectPending, setFormToken, tokenInput]);

  const reportError = useCallback((errorCode: unknown) => {
    setFormToken("");
    rejectPending(new Error("Something went wrong, please try again in a moment."));
    console.warn("[turnstile] Widget challenge failed.", {
      errorCode: String(errorCode).slice(0, 32),
    });
    if (idRef.current) window.turnstile?.reset(idRef.current);
  }, [rejectPending, setFormToken]);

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
        setFormToken(token);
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
      "expired-callback": () => reportError("expired"),
      "error-callback": (errorCode: unknown) => {
        const errorFamily = Math.floor(Number(errorCode) / 1000);
        if (autoRecover && [100, 300, 600].includes(errorFamily)) {
          reportError(errorCode);
          if (automaticRecoveries.current >= 2 || retryTimer.current !== null) return true;
          automaticRecoveries.current += 1;
          retryTimer.current = window.setTimeout(() => {
            retryTimer.current = null;
            if (idRef.current) window.turnstile?.reset(idRef.current);
          }, 750 * automaticRecoveries.current);
          return true;
        }
        reportError(errorCode);
        return autoRecover;
      },
      retry: autoRecover ? "never" : "auto",
    });
    readyCb.current?.(requestToken);
  }, [autoRecover, isConfigured, mode, reportError, requestToken, setFormToken, siteKey]);

  useEffect(() => {
    mount();
    return () => {
      if (retryTimer.current !== null) {
        window.clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
      rejectPending(new Error("Something went wrong, please try again in a moment."));
      setFormToken("");
      readyCb.current?.(null);
      if (idRef.current) window.turnstile?.remove(idRef.current);
      idRef.current = null;
    };
  }, [mount, rejectPending, setFormToken]);

  useEffect(() => {
    if (resetKey && idRef.current) {
      window.turnstile?.reset(idRef.current);
      setFormToken("");
      readyCb.current?.(requestToken);
    }
  }, [resetKey, requestToken, setFormToken]);

  return (
    <>
      {isConfigured ? (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onLoad={mount}
          onError={() => reportError("script-load")}
        />
      ) : null}
      <div ref={ref} />
    </>
  );
}

import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import {
  consultationFeeSubunits,
  getRazorpayConfigReadiness,
  getRazorpayPaymentPageUrl,
  type PaymentCurrency,
} from "@/lib/razorpay-config";

export type RazorpayConfig = {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  amount: number;
  currency: string;
};

export type RazorpayEntity = {
  id: string;
  amount: number;
  currency: string;
  status: string;
  order_id?: string;
  method?: string;
  bank?: string;
  card?: { network?: string; last4?: string };
  captured?: boolean;
  error_code?: string;
  error_description?: string;
};

export class RazorpayConfigurationError extends Error {
  constructor() {
    super("Razorpay payment configuration is incomplete or invalid.");
    this.name = "RazorpayConfigurationError";
  }
}

const CONSULTATION_FEE_SUBUNITS = 50_000;

function configuredAmount(currency: string) {
  return currency === "USD" ? consultationFeeSubunits("USD") : CONSULTATION_FEE_SUBUNITS;
}

function configuredCurrency() {
  const currency = (process.env.RAZORPAY_CURRENCY || "INR").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new RazorpayConfigurationError();
  try {
    new Intl.NumberFormat("en-IN", { style: "currency", currency }).format(0);
  } catch {
    throw new RazorpayConfigurationError();
  }
  return currency;
}

export function getPublicRazorpayConfig(selectedCurrency?: PaymentCurrency) {
  const readinessInput = getRazorpayConfigReadinessInput();
  const readiness = getRazorpayConfigReadiness(readinessInput);
  const currency = selectedCurrency || configuredCurrency();
  const rawPaymentPageUrl = currency === "USD"
    ? process.env.RAZORPAY_PAYMENT_PAGE_URL_USD
    : process.env.RAZORPAY_PAYMENT_PAGE_URL;
  const paymentPageUrl = getRazorpayPaymentPageUrl(rawPaymentPageUrl, {
    nodeEnv: process.env.NODE_ENV,
    vercelEnv: process.env.VERCEL_ENV,
  });
  if (rawPaymentPageUrl?.trim() && !paymentPageUrl) {
    console.warn("[schedule-meeting] Razorpay hosted payment URL was rejected", {
      configured: true,
      validForEnvironment: false,
      currency,
    });
  }
  const amount = configuredAmount(currency);

  return {
    amount,
    currency,
    keyId: readiness.configured ? readinessInput.keyId || null : null,
    paymentPageUrl,
    configured: readiness.configured || Boolean(paymentPageUrl),
  };
}

export function getRazorpayConfigReadinessDiagnostics() {
  return getRazorpayConfigReadiness(getRazorpayConfigReadinessInput());
}

function getRazorpayConfigReadinessInput() {
  const mode = process.env.RAZORPAY_MODE?.trim().toLowerCase() || "";
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";
  return {
    mode,
    livePaymentsEnabled: process.env.RAZORPAY_LIVE_PAYMENTS_ENABLED,
    keyId,
    keySecret,
    webhookSecret,
  };
}

export function getRazorpayConfig(currency?: PaymentCurrency): RazorpayConfig {
  const publicConfig = getPublicRazorpayConfig(currency);
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || "";
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || "";
  if (!publicConfig.configured || !publicConfig.keyId) throw new RazorpayConfigurationError();
  return {
    keyId: publicConfig.keyId,
    keySecret,
    webhookSecret,
    amount: publicConfig.amount,
    currency: publicConfig.currency,
  };
}

function authorization(config: RazorpayConfig) {
  return `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`;
}

async function razorpayRequest<T>(config: RazorpayConfig, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
    ...init,
    headers: {
      Authorization: authorization(config),
      "Content-Type": "application/json",
      ...init?.headers,
    },
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!response.ok) {
    console.error("[schedule-meeting] Razorpay API request failed", { status: response.status, path });
    throw new Error("The payment service could not process this request.");
  }
  return response.json() as Promise<T>;
}

export function createRazorpayOrder(config: RazorpayConfig, bookingReference: string, amount = config.amount, currency = config.currency) {
  return razorpayRequest<RazorpayEntity>(config, "orders", {
    method: "POST",
    body: JSON.stringify({
      amount,
      currency,
      receipt: bookingReference,
      notes: { booking_reference: bookingReference },
    }),
  });
}

export function fetchRazorpayPayment(config: RazorpayConfig, paymentId: string) {
  return razorpayRequest<RazorpayEntity>(config, `payments/${encodeURIComponent(paymentId)}`, { method: "GET" });
}

export function fetchRazorpayOrder(config: RazorpayConfig, orderId: string) {
  return razorpayRequest<RazorpayEntity>(config, `orders/${encodeURIComponent(orderId)}`, { method: "GET" });
}

function validHmac(candidate: string, secret: string, content: string) {
  if (!/^[a-f\d]{64}$/i.test(candidate)) return false;
  const expected = createHmac("sha256", secret).update(content).digest();
  const supplied = Buffer.from(candidate, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function verifyRazorpayCheckoutSignature(orderId: string, paymentId: string, signature: string, secret: string) {
  return validHmac(signature, secret, `${orderId}|${paymentId}`);
}

export function verifyRazorpayWebhookSignature(body: string, signature: string, secret: string) {
  return validHmac(signature, secret, body);
}

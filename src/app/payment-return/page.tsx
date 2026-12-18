"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import styles from "./payment-return.module.css";

type State = "success" | "pending" | "failure";

const mockReference = "AGM-MOCK-20261217";

function PaymentReturnContent() {
  const searchParams = useSearchParams();
  const requested = searchParams.get("state");
  const initialState: State =
    requested === "success" || requested === "pending" || requested === "failure"
      ? requested
      : "pending";
  const [state, setState] = useState<State>(initialState);

  const content = {
    success: {
      icon: "✓",
      title: "Payment confirmed",
      body: "This is a mock confirmed state. A live payment must be verified by an authorized server-side transaction process.",
    },
    pending: {
      icon: "…",
      title: "Payment status pending",
      body: "This is a mock pending state. Do not assume that the payment succeeded until transaction verification is complete.",
    },
    failure: {
      icon: "!",
      title: "Payment could not be completed",
      body: "This is a mock failure state. Please retry or contact Astronis Global for assistance.",
    },
  }[state];

  return (
    <section className={styles.page}>
      <div className={`${styles.card} ${styles[state]}`}>
        <div className={styles.icon} aria-hidden="true">{content.icon}</div>
        <p className={styles.eyebrow}>ASTRONIS GLOBAL · PAYMENT STATUS</p>
        <h1>{content.title}</h1>
        <p className={styles.body}>{content.body}</p>
        <dl>
          <div><dt>Mock reference</dt><dd>{mockReference}</dd></div>
          <div><dt>Consultation fee</dt><dd>₹500</dd></div>
        </dl>
        <div className={styles.actions}>
          <Link href="/">Return to Astronis Global</Link>
          <Link href="/schedule-meeting">Schedule another meeting</Link>
        </div>
        <div className={styles.mockControls} aria-label="Mock payment states">
          {(["success", "pending", "failure"] as State[]).map((item) => (
            <button type="button" key={item} onClick={() => setState(item)}>{item}</button>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function PaymentReturnPage() {
  return (
    <Suspense fallback={null}>
      <PaymentReturnContent />
    </Suspense>
  );
}

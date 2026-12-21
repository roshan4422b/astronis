import type { Metadata } from "next";
import styles from "./currency-prototype.module.css";

export const metadata: Metadata = {
  title: "Currency Selection Prototype",
  description: "A visual prototype of Astronis Global consultation currency options.",
};

const currencyOptions = [
  { label: "Pay in INR", amount: "₹5,000" },
  { label: "Pay in USD", amount: "$100" },
];

export default function CurrencyPrototypePage() {
  return (
    <section className={styles.page} aria-labelledby="currency-prototype-title">
      <div className={styles.card}>
        <p className={styles.eyebrow}>ASTRONIS GLOBAL · CONSULTATION</p>
        <h1 id="currency-prototype-title">Choose your payment currency</h1>
        <p className={styles.description}>
          Select a currency option for your consultation.
        </p>
        <div className={styles.options} role="group" aria-label="Currency options">
          {currencyOptions.map((option) => (
            <button className={styles.option} type="button" disabled key={option.label}>
              <span className={styles.optionLabel}>{option.label}</span>
              <span className={styles.amount}>{option.amount}</span>
            </button>
          ))}
        </div>
        <p className={styles.note}>Visual prototype only · payments are not connected.</p>
      </div>
    </section>
  );
}

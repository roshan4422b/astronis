"use client";

import { useState } from "react";
import styles from "./currency-selector.module.css";

const currencies = [
  { code: "INR", symbol: "₹", amount: "5,000", name: "Indian Rupee" },
  { code: "USD", symbol: "$", amount: "100", name: "US Dollar" },
] as const;

type CurrencyCode = (typeof currencies)[number]["code"];

export default function CurrencySelector() {
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>("INR");
  const selected = currencies.find(({ code }) => code === selectedCurrency) ?? currencies[0];

  return (
    <div className={styles.page}>
      <section className={styles.card} aria-labelledby="currency-title">
        <div className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">A</span>
          <span>Astronis Global</span>
        </div>

        <p className={styles.eyebrow}>CONSULTATION</p>
        <h1 id="currency-title">Choose your currency</h1>
        <p className={styles.intro}>
          Select the currency you prefer to view for your consultation fee.
        </p>

        <fieldset className={styles.options}>
          <legend className={styles.legend}>Currency</legend>
          {currencies.map((currency) => {
            const isSelected = currency.code === selectedCurrency;

            return (
              <label
                className={`${styles.option} ${isSelected ? styles.optionSelected : ""}`}
                key={currency.code}
              >
                <input
                  type="radio"
                  name="consultation-currency"
                  value={currency.code}
                  checked={isSelected}
                  onChange={() => setSelectedCurrency(currency.code)}
                />
                <span className={styles.radioMark} aria-hidden="true" />
                <span className={styles.optionCopy}>
                  <strong>{currency.code} <span>—</span> {currency.symbol}{currency.amount}</strong>
                  <small>{currency.name}</small>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div className={styles.fee} aria-live="polite" aria-atomic="true">
          <span>Consultation fee</span>
          <strong>{selected.symbol}{selected.amount} <small>{selected.code}</small></strong>
        </div>

        <p className={styles.note}>Currency selection is a display-only prototype.</p>
      </section>
    </div>
  );
}

import styles from "./currency-prototype-options.module.css";
import { currencyPrototypeLinks } from "./currency-prototype-links";

const currencyOptions = [
  { label: "Pay in INR", amount: "₹5,000", href: "https://rzp.io/rzp/5Dxl1eTg.inr" },
  { label: "Pay in USD", amount: "$100", href: "https://rzp.io/rzp/Hq7u57i.usd" },
];

export default function CurrencyPrototypeOptions({
  className = "",
  titleId = "currency-prototype-title",
}: {
  className?: string;
  titleId?: string;
}) {
  return (
    <div className={`${styles.card} ${className}`}>
      <p className={styles.eyebrow}>ASTRONIS GLOBAL · CONSULTATION</p>
      <h1 id={titleId}>Choose your payment currency</h1>
      <p className={styles.description}>
        Select a currency option for your consultation.
      </p>
      <div className={styles.options} role="group" aria-label="Currency options">
        {currencyOptions.map((option) => {
          const contents = (
            <>
              <span className={styles.optionLabel}>{option.label}</span>
              <span className={styles.amount}>{option.amount}</span>
            </>
          );
          return option.href ? (
            <a
              className={styles.option}
              href={option.href}
              target="_blank"
              rel="noopener noreferrer"
              key={option.label}
            >
              {contents}
            </a>
          ) : (
            <button className={styles.option} type="button" disabled key={option.label}>
              {contents}
            </button>
          );
        })}
      </div>
      <p className={styles.note}>
        {currencyOptions.some((option) => option.href)
          ? "Prototype buttons open configured links in a new tab."
          : "Visual prototype only · add links in the currency prototype link config."}
      </p>
    </div>
  );
}

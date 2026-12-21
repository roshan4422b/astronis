import styles from "./currency-prototype-options.module.css";

const currencyOptions = [
  { label: "Pay in INR", amount: "₹5,000" },
  { label: "Pay in USD", amount: "$100" },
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
        {currencyOptions.map((option) => (
          <button className={styles.option} type="button" disabled key={option.label}>
            <span className={styles.optionLabel}>{option.label}</span>
            <span className={styles.amount}>{option.amount}</span>
          </button>
        ))}
      </div>
      <p className={styles.note}>Visual prototype only · payments are not connected.</p>
    </div>
  );
}

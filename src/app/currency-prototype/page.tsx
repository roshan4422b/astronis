import type { Metadata } from "next";
import CurrencyPrototypeOptions from "../_components/currency-prototype-options";
import styles from "./currency-prototype.module.css";

export const metadata: Metadata = {
  title: "Currency Selection Prototype",
  description: "A visual prototype of Astronis Global consultation currency options.",
};

export default function CurrencyPrototypePage() {
  return (
    <section className={styles.page} aria-labelledby="currency-prototype-title">
      <CurrencyPrototypeOptions />
    </section>
  );
}

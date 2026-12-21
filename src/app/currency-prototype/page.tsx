import type { Metadata } from "next";
import CurrencySelector from "./currency-selector";

export const metadata: Metadata = {
  title: "Consultation Currency Prototype | Astronis Global",
  robots: { index: false, follow: false },
};

export default function CurrencyPrototypePage() {
  return <CurrencySelector />;
}

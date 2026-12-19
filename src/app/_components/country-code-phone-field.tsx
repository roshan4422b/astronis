"use client";

import { useState } from "react";
import type { InputHTMLAttributes } from "react";
import CountryCodeSelector from "./country-code-selector";
import styles from "./country-code-phone-field.module.css";
import { formatPhoneNumber, splitPhoneNumber, type PhoneParts } from "@/lib/phone-number";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange" | "name"> & {
  name?: string;
  value?: string;
  onChange?: (phone: string) => void;
  defaultCountryCode?: string;
  countryCodeSize?: "default" | "large";
};

export default function CountryCodePhoneField({
  name,
  value,
  onChange,
  defaultCountryCode = "+91",
  countryCodeSize = "default",
  className,
  autoComplete = "tel-national",
  ...inputProps
}: Props) {
  const [uncontrolledParts, setUncontrolledParts] = useState<PhoneParts>({
    dialCode: defaultCountryCode,
    nationalNumber: "",
  });
  const parts = value === undefined
    ? uncontrolledParts
    : splitPhoneNumber(value, uncontrolledParts.dialCode || defaultCountryCode);
  const submittedPhone = formatPhoneNumber(parts);

  function updatePhone(next: PhoneParts) {
    setUncontrolledParts(next);
    onChange?.(formatPhoneNumber(next));
  }

  return (
    <>
      <div className={styles.control}>
        <CountryCodeSelector
          value={parts.dialCode}
          onChange={(dialCode) => updatePhone({ ...parts, dialCode })}
          className={styles.countryCode}
          size={countryCodeSize}
        />
        <input
          {...inputProps}
          type="tel"
          inputMode="tel"
          autoComplete={autoComplete}
          className={`${styles.number} ${className ?? ""}`}
          value={parts.nationalNumber}
          onChange={(event) => updatePhone(splitPhoneNumber(event.currentTarget.value, parts.dialCode))}
        />
      </div>
      {name ? <input className={styles.hidden} type="hidden" name={name} value={submittedPhone} hidden /> : null}
    </>
  );
}

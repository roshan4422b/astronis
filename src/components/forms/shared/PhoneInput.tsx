import type { InputHTMLAttributes } from "react";
import CountryCodePhoneField from "@/app/_components/country-code-phone-field";
import styles from "@/components/forms/formStyles.module.css";

type PhoneInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "onChange"> & {
  label: string;
  error?: string;
  value?: string;
  onChange?: (phone: string) => void;
};

export default function PhoneInput({ label, error, id, value, onChange, ...props }: PhoneInputProps) {
  return (
    <label className={styles.field} htmlFor={id}>
      <span className={styles.fieldLabel}>{label}</span>
      <CountryCodePhoneField
        id={id}
        value={value}
        onChange={onChange}
        className={styles.input}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        {...props}
      />
      {error ? (
        <span id={`${id}-error`} className={styles.errorText}>
          {error}
        </span>
      ) : null}
    </label>
  );
}

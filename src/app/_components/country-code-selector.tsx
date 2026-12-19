"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import countryTelephoneData from "country-telephone-data";
import styles from "./country-code-selector.module.css";

type CountryEntry = {
  name: string;
  iso2: string;
  dialCode: string;
};

type Props = {
  value: string;
  onChange: (dialCode: string) => void;
  name?: string;
  ariaLabel?: string;
  className?: string;
  size?: "default" | "large";
};

function CountryFlag({ iso2 }: { iso2: string }) {
  return (
    <span
      className={styles.flag}
      style={{ backgroundImage: `url("/country-flags/${iso2.toLowerCase()}.svg")` }}
      aria-hidden="true"
    />
  );
}

const countries = (countryTelephoneData.allCountries as CountryEntry[])
  .slice()
  .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

export default function CountryCodeSelector({
  value,
  onChange,
  name,
  ariaLabel = "Country calling code",
  className,
  size = "default",
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [popoverPosition, setPopoverPosition] = useState({ left: 16, top: 16, width: 330 });
  const [selectedIso2, setSelectedIso2] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const selected = countries.find((country) => country.iso2 === selectedIso2 && `+${country.dialCode}` === value)
    ?? countries.find((country) => `+${country.dialCode}` === value)
    ?? countries.find((country) => country.iso2.toLowerCase() === "in")
    ?? countries[0];

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/^\+/, "");
    if (!needle) return countries;
    return countries.filter((country) =>
      country.name.toLowerCase().includes(needle)
      || country.dialCode.includes(needle),
    );
  }, [query]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const positionPopover = () => {
    const rect = root.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(330, window.innerWidth - 32);
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - width - 16));
    const estimatedHeight = 340;
    const top = rect.bottom + estimatedHeight <= window.innerHeight
      ? rect.bottom + 6
      : Math.max(16, rect.top - estimatedHeight - 6);
    setPopoverPosition({ left, top, width });
  };

  const toggleOpen = () => {
    if (!open) positionPopover();
    setOpen((current) => !current);
  };

  return (
    <div ref={root} className={`${styles.root} ${size === "large" ? styles.large : ""} ${className ?? ""}`}>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <button
        type="button"
        className={styles.trigger}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
      >
        <CountryFlag iso2={selected.iso2} />
        <span className={styles.code}>+{selected.dialCode}</span>
        <span className={styles.chevron} aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div
          className={styles.popover}
          style={{ left: popoverPosition.left, top: popoverPosition.top, width: popoverPosition.width }}
        >
          <input
            autoFocus
            type="search"
            className={styles.search}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search country or code"
            aria-label="Search countries"
          />
          <div className={styles.list} role="listbox" aria-label="Country calling codes">
            {filtered.map((country) => {
              const dialCode = `+${country.dialCode}`;
              return (
                <button
                  type="button"
                  role="option"
                  className={styles.option}
                  key={`${country.iso2}-${country.dialCode}-${country.name}`}
                  aria-selected={country.iso2 === selected.iso2}
                  onClick={() => {
                    setSelectedIso2(country.iso2);
                    onChange(dialCode);
                    setQuery("");
                    setOpen(false);
                  }}
                >
                  <CountryFlag iso2={country.iso2} />
                  <span className={styles.name}>{country.name}</span>
                  <span className={styles.optionCode}>{dialCode}</span>
                </button>
              );
            })}
            {filtered.length === 0 && <p className={styles.empty}>No matching countries</p>}
          </div>
        </div>
      )}
    </div>
  );
}

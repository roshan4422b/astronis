import countryTelephoneData from "country-telephone-data";

type CountryEntry = { dialCode: string };
export type PhoneParts = { dialCode: string; nationalNumber: string };

const dialCodes = Array.from(new Set(
  (countryTelephoneData.allCountries as CountryEntry[]).map(({ dialCode }) => `+${dialCode}`),
)).sort((first, second) => second.length - first.length);

export function splitPhoneNumber(value: string, fallbackDialCode: string): PhoneParts {
  const phone = value.trim();
  const dialCode = dialCodes.find((code) => phone.startsWith(code));
  return dialCode
    ? {
      dialCode,
      nationalNumber: phone.slice(dialCode.length).trim().replace(/^\(0\)\s*/, "").replace(/^[\s().-]+/, ""),
    }
    : { dialCode: fallbackDialCode, nationalNumber: phone };
}

export function formatPhoneNumber({ dialCode, nationalNumber }: PhoneParts) {
  const phone = nationalNumber.trim();
  return phone ? `${dialCode} ${phone}` : "";
}

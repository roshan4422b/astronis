"use client";

import { useState } from "react";
import { countries, countrySubdivisionOptions } from "@/data/professional-application-taxonomy";

const indianCities = [
  "Ahmedabad", "Bengaluru", "Bhopal", "Chandigarh", "Chennai", "Delhi", "Gurugram",
  "Hyderabad", "Jaipur", "Kochi", "Kolkata", "Lucknow", "Mumbai", "New Delhi",
  "Noida", "Pune", "Surat", "Thiruvananthapuram",
];

const unitedStatesCities = [
  "Atlanta", "Austin", "Boston", "Chicago", "Dallas", "Denver", "Houston", "Los Angeles",
  "Miami", "New York", "Philadelphia", "Phoenix", "San Diego", "San Francisco", "Seattle",
  "Washington",
];

export default function ProfessionalLocationFields({
  labelClassName = "",
}: {
  labelClassName?: string;
}) {
  const [country, setCountry] = useState("");
  const [state, setState] = useState("");
  const [city, setCity] = useState("");
  const location = [country, state, city].filter(Boolean).join(", ");

  return <>
    <input type="hidden" name="location" value={location} />
    <label className={labelClassName}>
      <span>Country *</span>
      <select name="country" required value={country} onChange={(event) => { setCountry(event.target.value); setState(""); setCity(""); }}>
        <option value="">Select country</option>
        {countries.map((item) => <option key={item.code} value={item.label}>{item.label}</option>)}
      </select>
    </label>
    <label className={labelClassName}>
      <span>State / Province *</span>
      {countrySubdivisionOptions[country]
        ? <select name="state" required value={state} onChange={(event) => setState(event.target.value)}><option value="">Select state / province</option>{countrySubdivisionOptions[country].map((item) => <option key={item}>{item}</option>)}</select>
        : <input name="state" required maxLength={120} value={state} onChange={(event) => setState(event.target.value)} placeholder="Enter state / province" />}
    </label>
    <label className={labelClassName}>
      <span>City *</span>
      {country === "India"
        ? <select name="city" required value={city} onChange={(event) => setCity(event.target.value)}><option value="">Select city</option>{indianCities.map((item) => <option key={item}>{item}</option>)}</select>
        : country === "United States"
          ? <select name="city" required value={city} onChange={(event) => setCity(event.target.value)}><option value="">Select city</option>{unitedStatesCities.map((item) => <option key={item}>{item}</option>)}</select>
          : <input name="city" required maxLength={120} value={city} onChange={(event) => setCity(event.target.value)} placeholder="Enter city" />}
    </label>
  </>;
}

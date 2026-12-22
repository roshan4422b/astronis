"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  scheduleMeetingCategoryTitles,
  servicesForScheduleMeetingCategory,
} from "@/data/schedule-meeting-options";
import styles from "./schedule-meeting-modal.module.css";
import EnquiryAgreementCheckbox, { enquiryAgreementMessage } from "./enquiry-agreement-checkbox";
import EmailOtpVerification from "./email-otp-verification";
import CountryCodeSelector from "./country-code-selector";
import CurrencyPrototypeOptions from "./currency-prototype-options";
import { fetchWithCaptchaRetry, getEmailVerification } from "@/lib/form-verification.client";

type Details = { name: string; phone: string; code: string; email: string; organisation: string; category: string; service: string; team: string; turnover: string; additionalRequirements: string };
type PaymentConfig = { amount: number; currency: string; paymentPageUrl: string | null; configured: boolean; captchaTestMode: boolean };

const blank: Details = { name: "", phone: "", code: "+91", email: "", organisation: "", category: "", service: "", team: "", turnover: "", additionalRequirements: "" };
const teams = ["Just me", "2–10", "11–50", "51–200", "201–500", "500+"];
const turnovers = ["Pre-revenue", "Below ₹10 lakh", "₹10 lakh–₹50 lakh", "₹50 lakh–₹1 crore", "₹1 crore–₹10 crore", "₹10 crore–₹50 crore", "Above ₹50 crore", "Prefer not to disclose"];
const modes = ["Video Meeting", "Phone Call", "In-Person Meeting"];
const zones = ["Asia/Kolkata", "Asia/Dubai", "Europe/London", "America/New_York"];
const meetingTimes = Array.from({ length: 21 }, (_, index) => {
  const minutes = 9 * 60 + 30 + index * 30;
  const hour24 = Math.floor(minutes / 60);
  const hour12 = hour24 % 12 || 12;
  return `${hour12}:${minutes % 60 === 0 ? "00" : "30"} ${hour24 < 12 ? "AM" : "PM"}`;
});

function dayKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }

function paymentErrorMessage(error: unknown, fallback: string) {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return "This is taking longer than expected. Please retry.";
  }
  if (error instanceof TypeError) {
    return "We couldn't connect to the payment service. Check your connection and retry.";
  }
  const message = error instanceof Error ? error.message : fallback;
  return /captcha|security verification/i.test(message)
    ? "Something went wrong, please try again in a moment."
    : message;
}

function meetingSubmissionErrorMessage(error: unknown) {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return "Your meeting request is taking longer than expected. Please retry.";
  }
  if (error instanceof TypeError) {
    return "We couldn't submit your meeting request. Check your connection and retry.";
  }
  const message = error instanceof Error ? error.message : "We couldn't submit your meeting request. Please retry.";
  return /captcha|security verification/i.test(message)
    ? "Something went wrong, please try again in a moment."
    : message;
}

export default function ScheduleMeetingModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const [step, setStep] = useState(1);
  const [details, setDetails] = useState(blank);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [mode, setMode] = useState("");
  const [zone, setZone] = useState("Asia/Kolkata");
  const [enquiryAgreementAccepted, setEnquiryAgreementAccepted] = useState(false);
  const [enquiryAgreementError, setEnquiryAgreementError] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [message, setMessage] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [currencyPreviewOpen, setCurrencyPreviewOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const dialog = useRef<HTMLDivElement>(null);
  const currencyPreviewDialog = useRef<HTMLElement>(null);
  const proceedToPaymentButton = useRef<HTMLButtonElement>(null);
  const currencyPreviewOpenRef = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const submissionKey = useRef("");
  const submissionFingerprint = useRef("");
  const submissionInFlight = useRef(false);

  useEffect(() => {
    const launch = () => {
      currencyPreviewOpenRef.current = false;
      setCurrencyPreviewOpen(false);
      setStep(1);
      setMessage("");
      submissionKey.current = "";
      submissionFingerprint.current = "";
      submissionInFlight.current = false;
      setSubmittingRequest(false);
    };
    window.addEventListener("astronis:open-scheduler", launch);
    return () => window.removeEventListener("astronis:open-scheduler", launch);
  }, []);

  useEffect(() => {
    if (!open) return;
    if (currencyPreviewOpen) {
      currencyPreviewDialog.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    } else {
      proceedToPaymentButton.current?.focus();
    }
  }, [currencyPreviewOpen, open]);

  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.current?.focus();
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (currencyPreviewOpenRef.current) {
          currencyPreviewOpenRef.current = false;
          setCurrencyPreviewOpen(false);
        } else {
          onClose();
        }
        return;
      }
      const focusScope = currencyPreviewOpenRef.current ? currencyPreviewDialog.current : dialog.current;
      if (event.key !== "Tab" || !focusScope) return;
      const focusable = Array.from(focusScope.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href]'));
      if (!focusable.length) return;
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === focusScope)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", keyboard);
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener("keydown", keyboard); previousFocus.current?.focus(); };
  }, [open, onClose]);

  useEffect(() => {
    if (!open || step !== 3 || paymentConfig) return;
    let active = true;
    fetch("/api/schedule-meeting/payment-config", {
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    })
      .then(async (response) => {
        const result: unknown = await response.json();
        if (!response.ok || !result || typeof result !== "object") throw new Error("The consultation fee is temporarily unavailable.");
        const config = result as PaymentConfig;
        if (!Number.isSafeInteger(config.amount) || config.amount <= 0 || !/^[A-Z]{3}$/.test(config.currency) ||
            (config.paymentPageUrl !== null && typeof config.paymentPageUrl !== "string") ||
            typeof config.captchaTestMode !== "boolean") {
          throw new Error("The consultation fee is temporarily unavailable.");
        }
        if (active) {
          setPaymentConfig(config);
        }
      })
      .catch((error: unknown) => {
        if (active) setMessage(paymentErrorMessage(error, "The consultation fee is temporarily unavailable."));
      });
    return () => { active = false; };
  }, [open, step, paymentConfig]);

  if (!open || !mounted) return null;
  const update = (key: keyof Details, value: string) => setDetails((current) => ({ ...current, [key]: value }));
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const offset = (firstDay.getDay() + 6) % 7;
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const earliest = new Date(); earliest.setHours(0, 0, 0, 0);
  const validDetails = details.name.trim().length > 1 && /^\+?[\d\s()-]{7,18}$/.test(details.phone) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email) && details.organisation.trim() && details.category && details.service && details.team && details.turnover;

  const editStep = (target: number) => {
    setCaptchaReset((current) => current + 1);
    setStep(target);
    setMessage("");
  };
  const close = () => {
    currencyPreviewOpenRef.current = false;
    setCurrencyPreviewOpen(false);
    onClose();
    window.setTimeout(() => {
      setStep(1);
      setDetails({ ...blank });
      setDate("");
      setTime("");
      setMode("");
      setZone("Asia/Kolkata");
      setEnquiryAgreementAccepted(false);
      setEnquiryAgreementError("");
      setCaptchaReset((current) => current + 1);
      setMessage("");
      submissionKey.current = "";
      submissionFingerprint.current = "";
      submissionInFlight.current = false;
      setSubmittingRequest(false);
    }, 250);
  };
  const submitRequestAndOpenPaymentOptions = async () => {
    if (submissionInFlight.current) return;
    if (!enquiryAgreementAccepted) {
      setEnquiryAgreementError(enquiryAgreementMessage);
      return;
    }
    const verificationScope = dialog.current;
    if (!verificationScope) return;

    const booking = {
      name: details.name,
      phone: `${details.code}${details.phone.replace(/\D/g, "")}`,
      email: details.email,
      organisation: details.organisation,
      category: details.category,
      service: details.service,
      team: details.team,
      turnover: details.turnover,
      date,
      time,
      timezone: zone,
      mode,
      additionalRequirements: details.additionalRequirements,
    };
    const fingerprint = JSON.stringify(booking);
    if (submissionFingerprint.current !== fingerprint) {
      submissionFingerprint.current = fingerprint;
      submissionKey.current = crypto.randomUUID();
    }

    submissionInFlight.current = true;
    setSubmittingRequest(true);
    setMessage("");
    try {
      const verification = getEmailVerification(verificationScope);
      const response = await fetchWithCaptchaRetry(verificationScope, "/api/schedule-meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          ...booking,
          idempotencyKey: submissionKey.current,
          consent: true,
          enquiryAgreementAccepted: "yes",
          enquiryAgreementId: "enquiry-communication-consultation-consent",
          captchaToken: verificationScope.querySelector<HTMLInputElement>('input[name="captchaToken"]')?.value || "",
          humanVerificationToken: verification.humanVerificationToken,
          emailVerificationToken: verification.emailVerificationToken,
          website: verificationScope.querySelector<HTMLInputElement>('input[name="website"]')?.value || "",
        }),
      });
      const result = await response.json() as { success?: boolean; message?: string; emailsSent?: boolean };
      if (!response.ok || !result.success) {
        throw new Error(result.message || "We couldn't submit your meeting request. Please retry.");
      }
      setMessage(result.emailsSent === false
        ? "Your meeting request was saved, but one or more confirmation emails could not be sent. Please contact advisory@astronisglobal.com if needed."
        : "");
      currencyPreviewOpenRef.current = true;
      setCurrencyPreviewOpen(true);
    } catch (error) {
      setMessage(meetingSubmissionErrorMessage(error));
    } finally {
      submissionInFlight.current = false;
      setSubmittingRequest(false);
    }
  };
  return createPortal(<>
    <div className={styles.backdrop} onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section className={styles.dialog} role="dialog" aria-modal={!currencyPreviewOpen} aria-hidden={currencyPreviewOpen || undefined} aria-labelledby="meeting-title" tabIndex={-1} ref={dialog}>
      <button className={styles.close} type="button" onClick={close} aria-label="Close scheduling form">×</button>
      <>
        <div className={styles.heading}><p className={styles.eyebrow}>ASTRONIS GLOBAL · CONSULTATION</p><h2 id="meeting-title">Schedule a Consultation</h2><p>Connect with our experts to discuss your business, legal, regulatory, and advisory requirements.</p></div>
        <ol className={styles.progress} aria-label="Booking steps">{["Your Details", "Date & Time", "Review & Confirm"].map((label, index) => <li key={label} className={step === index + 1 ? styles.active : step > index + 1 ? styles.complete : ""}><span>{step > index + 1 ? "✓" : index + 1}</span>{label}</li>)}</ol>
        {step === 1 && <div className={styles.formGrid}>
          <label>Full name <b>*</b><input autoComplete="name" value={details.name} onChange={(e) => update("name", e.target.value)} placeholder="Your full name" required /></label>
          <label>Mobile number <b>*</b><div className={styles.phone}><CountryCodeSelector value={details.code} onChange={(code) => update("code", code)} className={styles.countryCode} /><input type="tel" autoComplete="tel-national" value={details.phone} onChange={(e) => update("phone", e.target.value)} placeholder="Mobile number" required /></div></label>
          <label>Email address <b>*</b><input type="email" autoComplete="email" value={details.email} onChange={(e) => update("email", e.target.value)} placeholder="you@company.com" required /></label>
          <label>Organisation name <b>*</b><input autoComplete="organization" value={details.organisation} onChange={(e) => update("organisation", e.target.value)} placeholder="Company, firm, or business" required /></label>
          <label>
            Required Categories <b>*</b>
            <select value={details.category} onChange={(e) => {
              setDetails((current) => ({ ...current, category: e.target.value, service: "" }));
            }} required>
              <option value="">Choose a category</option>
              {scheduleMeetingCategoryTitles.map((category) => (
                <option key={category} value={category}>{category}</option>
              ))}
            </select>
          </label>
          <label>
            Service <b>*</b>
            <select value={details.service} onChange={(e) => update("service", e.target.value)} required disabled={!details.category}>
              <option value="">Choose a service</option>
              {servicesForScheduleMeetingCategory(details.category).map((service) => (
                <option key={service} value={service}>{service}</option>
              ))}
            </select>
          </label>
          <label>Number of team members <b>*</b><select value={details.team} onChange={(e) => update("team", e.target.value)} required><option value="">Select team size</option>{teams.map((option) => <option key={option}>{option}</option>)}</select></label>
          <label>Annual turnover <b>*</b><select value={details.turnover} onChange={(e) => update("turnover", e.target.value)} required><option value="">Select annual turnover</option>{turnovers.map((option) => <option key={option}>{option}</option>)}</select></label>
          <label>Additional information and requirements<textarea value={details.additionalRequirements} onChange={(e) => update("additionalRequirements", e.target.value)} placeholder="Tell us about your requirements, accessibility needs, or other details" rows={4} maxLength={2000} /></label>
        </div>}
        {step === 2 && <div className={styles.schedule}>
          <div className={styles.datePanel}><div className={styles.month}><button aria-label="Previous month" disabled={month.getFullYear() === earliest.getFullYear() && month.getMonth() === earliest.getMonth()} onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}>‹</button><strong>{month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</strong><button aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}>›</button></div><div className={styles.calendar}>{["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={`${d}${i}`} className={styles.weekday}>{d}</span>)}{Array.from({ length: offset }, (_, i) => <span key={`empty${i}`} />)}{Array.from({ length: days }, (_, i) => { const current = new Date(month.getFullYear(), month.getMonth(), i + 1); const key = dayKey(current); const disabled = current < earliest || current.getDay() === 0 || current.getDay() === 6; return <button key={key} disabled={disabled} aria-pressed={date === key} className={date === key ? styles.daySelected : ""} onClick={() => setDate(key)}>{i + 1}</button>; })}</div><p className={styles.note}>Choose a preferred weekday. Our team will confirm availability by email.</p></div>
          <div className={styles.timePanel}><label>Preferred time ({zone}) <b>*</b><select value={time} onChange={(e) => setTime(e.target.value)}><option value="">Choose a time</option>{meetingTimes.map((t) => <option key={t}>{t}</option>)}</select></label><label>Timezone <b>*</b><select value={zone} onChange={(e) => setZone(e.target.value)}>{zones.map((z) => <option key={z}>{z}</option>)}</select></label><p className={styles.note}>Times are shown in the selected timezone. Available preferences run from 9:30 AM to 7:30 PM.</p><fieldset><legend>Preferred meeting mode <b>*</b></legend><div className={styles.modes}>{modes.map((item, i) => <button type="button" key={item} aria-pressed={mode === item} className={mode === item ? styles.modeSelected : ""} onClick={() => setMode(item)}><span>{["◉", "☎", "⌂"][i]}</span>{item}</button>)}</div>{mode === "In-Person Meeting" && <p className={styles.note}>Location details will be shared by our team when your meeting is confirmed.</p>}{mode === "Video Meeting" && <p className={styles.note}>A video link will be shared after your meeting is confirmed.</p>}</fieldset></div>
        </div>}
        {step === 3 && <div className={styles.review}>        <div><h3>Contact details <button type="button" onClick={() => editStep(1)}>Edit</button></h3><dl>{[["Name", details.name], ["Mobile", `${details.code} ${details.phone}`], ["Email", details.email], ["Organisation", details.organisation], ["Required Categories", details.category], ["Service", details.service], ["Team size", details.team], ["Annual turnover", details.turnover]].map(([a,b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl></div><div><h3>Meeting preference <button type="button" onClick={() => editStep(2)}>Edit</button></h3><dl><div><dt>Date</dt><dd>{new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", { dateStyle: "full" })}</dd></div><div><dt>Time</dt><dd>{time} · {zone}</dd></div><div><dt>Mode</dt><dd>{mode}</dd></div></dl></div>
          <EmailOtpVerification
            emailAddress={details.email}
            resetKey={captchaReset}
            captchaTestModeCheck
            captchaTestMode={paymentConfig?.captchaTestMode}
            captchaTestModeWidget
            captchaPerRequest
            captchaMode="visible"
          />
        </div>}
        {step === 3 && <EnquiryAgreementCheckbox accepted={enquiryAgreementAccepted} error={enquiryAgreementError} errorId="consultation-enquiry-agreement-error" onChange={(accepted) => { setEnquiryAgreementAccepted(accepted); setEnquiryAgreementError(""); }} onInvalid={() => setEnquiryAgreementError(enquiryAgreementMessage)} additionalText="I confirm the information provided is accurate." />}
        {message && <p className={styles.error} role="alert">{message}</p>}
        <div className={styles.actions}>
          {step === 1 ? <>
            <button className={styles.textButton} onClick={close}>Cancel</button>
            <button className={styles.primary} disabled={!validDetails} onClick={() => { setStep(2); setMessage(""); }}>Continue to Date & Time <span>→</span></button>
          </> : step === 2 ? <>
            <button className={styles.textButton} onClick={() => editStep(1)}>← Back to Your Details</button>
            <button className={styles.primary} disabled={!date || !time || !mode} onClick={() => { setStep(3); setMessage(""); }}>Continue to Review <span>→</span></button>
          </> : <>
            <button className={styles.textButton} onClick={() => editStep(2)}>← Back to Meeting</button>
            <button
              ref={proceedToPaymentButton}
              type="button"
              className={styles.primary}
              disabled={submittingRequest}
              onClick={submitRequestAndOpenPaymentOptions}
            >
              {submittingRequest ? "Submitting Request..." : "Proceed to Payment"}
            </button>
          </>}
        </div>
      </>
    </section>
    </div>
    {currencyPreviewOpen && createPortal(
      <div
        className={styles.currencyPreviewBackdrop}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            currencyPreviewOpenRef.current = false;
            setCurrencyPreviewOpen(false);
          }
        }}
      >
        <section
          ref={currencyPreviewDialog}
          className={styles.currencyPreviewDialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="currency-preview-title"
          tabIndex={-1}
        >
          <button
            className={styles.currencyPreviewClose}
            type="button"
            aria-label="Close currency options"
            onClick={() => {
              currencyPreviewOpenRef.current = false;
              setCurrencyPreviewOpen(false);
            }}
          >
            ×
          </button>
          {message && <p className={styles.error} role="alert">{message}</p>}
          <CurrencyPrototypeOptions className={styles.currencyPreviewCard} titleId="currency-preview-title" />
        </section>
      </div>,
      document.body,
    )}
  </>, document.body);
}

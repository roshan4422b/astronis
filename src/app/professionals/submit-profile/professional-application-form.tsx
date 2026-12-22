"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import Icon from "@/app/_components/icon";
import EmailOtpVerification from "@/app/_components/email-otp-verification";
import { fetchWithCaptchaRetry, getEmailVerification } from "@/lib/form-verification.client";
import CountryCodeSelector from "@/app/_components/country-code-selector";
import {
  applicantDeclaration, applicationSteps, backgrounds, categories, countries, engagementOptions, experienceBands,
  hierarchiesFor, indianStates, countrySubdivisionOptions, isSeniorReview, positionsFor, positionDisplayLabel,
  specialisationsFor, subdivisionCountryCodes, regions, type CategoryCode,
} from "@/data/professional-application-taxonomy";
import styles from "./professional-application.module.css";
import { notifyFormSubmission } from "@/app/_components/form-submission-notice";

type Answers = {
  applicantName: string; email: string; phone: string;
  contactCountry: string; contactState: string; contactCity: string; otherContactCity: string;
  category: string; hierarchy: string; position: string; marketCountry: string; specialisations: string[];
  backgroundCodes: string[]; otherBackground: string; registrationType: string; registrationNumber: string;
  issuingBody: string; registrationJurisdiction: string; registrationDetails: string;
  experienceBand: string; exactYears: string; preferredCountry: string; preferredRegion: string;
  preferredState: string; preferredCity: string; currentCountry: string; currentCity: string;
  engagementType: string; currentOrganisation: string; currentDesignation: string; profileUrl: string;
  declarationAccepted: boolean; privacyConsentAccepted: boolean;
};
type FormErrors = Record<string, string>;
const initialAnswers: Answers = {
  applicantName: "", email: "", phone: "", category: "", hierarchy: "", position: "", marketCountry: "", specialisations: [],
  contactCountry: "India", contactState: "Delhi", contactCity: "", otherContactCity: "",
  backgroundCodes: [], otherBackground: "", registrationType: "", registrationNumber: "", issuingBody: "", registrationJurisdiction: "", registrationDetails: "",
  experienceBand: "", exactYears: "", preferredCountry: "", preferredRegion: "", preferredState: "", preferredCity: "", currentCountry: "", currentCity: "",
  engagementType: "", currentOrganisation: "", currentDesignation: "", profileUrl: "", declarationAccepted: false, privacyConsentAccepted: false,
};
const regulatedBackgrounds = new Set(["PQ-01", "PQ-02", "PQ-03", "PQ-04", "PQ-08", "PQ-09", "PQ-14"]);
const countriesListId = "professional-application-country-options";
const indianCityOptions = ["Ahmedabad", "Bengaluru", "Bhopal", "Chandigarh", "Chennai", "Delhi", "Gurugram", "Hyderabad", "Jaipur", "Kochi", "Kolkata", "Lucknow", "Mumbai", "New Delhi", "Noida", "Pune", "Surat", "Thiruvananthapuram"];
const unitedStatesCityOptions = ["Atlanta", "Austin", "Boston", "Chicago", "Dallas", "Denver", "Houston", "Los Angeles", "Miami", "New York", "Philadelphia", "Phoenix", "San Diego", "San Francisco", "Seattle", "Washington"];
// Fallback suggestions for the Indian city reference list when it cannot be reached.
const indianFallbackCitiesByState: Record<string, string[]> = { "Uttar Pradesh": ["Agra", "Aligarh", "Ayodhya", "Bareilly", "Firozabad", "Ghaziabad", "Gorakhpur", "Jhansi", "Kanpur", "Lucknow", "Mathura", "Meerut", "Moradabad", "Noida", "Prayagraj", "Saharanpur", "Varanasi"], Delhi: ["Delhi", "New Delhi"], Maharashtra: ["Mumbai", "Pune", "Nagpur", "Nashik", "Thane"], Karnataka: ["Bengaluru", "Mysuru", "Mangaluru", "Hubballi"], Gujarat: ["Ahmedabad", "Surat", "Vadodara", "Rajkot"], "Tamil Nadu": ["Chennai", "Coimbatore", "Madurai", "Salem"] };
const contactCitiesByCountry: Record<string, string[]> = { India: indianCityOptions, "United States": unitedStatesCityOptions, Canada: ["Calgary", "Montreal", "Ottawa", "Toronto", "Vancouver"], Australia: ["Adelaide", "Brisbane", "Canberra", "Melbourne", "Perth", "Sydney"], "United Kingdom": ["Belfast", "Birmingham", "Cardiff", "Edinburgh", "Glasgow", "London", "Manchester"], "United Arab Emirates": ["Abu Dhabi", "Ajman", "Dubai", "Fujairah", "Sharjah"] };

function getCountry(code: string) { return countries.find((country) => country.code === code); }
function getOption(options: { code: string; label: string }[], code: string) { return options.find((option) => option.code === code); }
function listLabel(options: { code: string; label: string }[], codes: string[]) { return codes.map((code) => getOption(options, code)?.label).filter(Boolean).join(", ") || "—"; }
function text(value: string) { return value.trim(); }
function emailIsValid(value: string) { return /^\S+@\S+\.\S+$/.test(value); }
function experienceBandForYears(value: string) {
  if (!value || !Number.isFinite(Number(value))) return "";
  const years = Number(value);
  const code = years < 3 ? "EX-01" : years < 6 ? "EX-02" : years < 9 ? "EX-03" : years < 13 ? "EX-04" : years < 19 ? "EX-05" : "EX-06";
  return experienceBands.find((band) => band.code === code)?.code || "";
}

export default function ProfessionalApplicationForm({
  maxFileBytes,
  internRecruitmentOpen,
  successHref = "/professionals",
  successLabel = "Return to Professionals",
}: {
  maxFileBytes: number;
  internRecruitmentOpen: boolean;
  successHref?: string;
  successLabel?: string;
}) {
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [phoneDialCode, setPhoneDialCode] = useState("+91");
  const [indiaCitiesByState, setIndiaCitiesByState] = useState<Record<string, string[]>>({});
  const [indiaCitiesLoadFailed, setIndiaCitiesLoadFailed] = useState(false);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<FormErrors>({});
  const [file, setFile] = useState<File | null>(null);
  const [profilePhoto, setProfilePhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
  const [cvPreviewUrl, setCvPreviewUrl] = useState("");
  const [attachmentPreview, setAttachmentPreview] = useState<"photo" | "cv" | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const cameraVideo = useRef<HTMLVideoElement>(null);
  const cameraStream = useRef<MediaStream | null>(null);
  const cameraRequestId = useRef(0);
  const photoPreviewObjectUrl = useRef("");
  const cvPreviewObjectUrl = useRef("");
  const cvInput = useRef<HTMLInputElement>(null);
  const formTop = useRef<HTMLDivElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const previousStep = useRef(step);
  const [fileError, setFileError] = useState("");
  const [website, setWebsite] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submissionInFlight = useRef(false);
  const submissionKey = useRef("");
  const [emailVerified, setEmailVerified] = useState(false);
  const [status, setStatus] = useState("");
  const [captchaTestMode, setCaptchaTestMode] = useState<boolean>();
  const [successReference, setSuccessReference] = useState("");
  const [preferredCountryInput, setPreferredCountryInput] = useState("");
  const [marketCountryInput, setMarketCountryInput] = useState("");
  const [currentCountryInput, setCurrentCountryInput] = useState("");
  const category = answers.category as CategoryCode | "";
  const hierarchyOptions = useMemo(() => category ? hierarchiesFor(category) : [], [category]);
  const roleOptions = useMemo(() => category && answers.hierarchy ? positionsFor(category, answers.hierarchy) : [], [category, answers.hierarchy]);
  const selectedPosition = roleOptions.find((position) => position.code === answers.position);
  const marketCountry = getCountry(answers.marketCountry);
  const preferredCountry = getCountry(answers.preferredCountry);
  const registrationVisible = answers.backgroundCodes.some((code) => regulatedBackgrounds.has(code));
  const registrationRequired = category === "LA" && answers.backgroundCodes.includes("PQ-01");
  const specializationOptions = useMemo(() => category ? specialisationsFor(category) : [], [category]);
  const engagementChoices = engagementOptions(internRecruitmentOpen);
  const needsSubdivision = Boolean(answers.preferredCountry && subdivisionCountryCodes.has(answers.preferredCountry));
  const subdivisionsFromIndia = answers.preferredCountry === "IN";
  const currentCountry = getCountry(answers.currentCountry);
  const indiaCitiesLoading = answers.contactCountry === "India"
    && Object.keys(indiaCitiesByState).length === 0
    && !indiaCitiesLoadFailed;
  const contactCityOptions = answers.contactCountry === "India"
    ? answers.contactState
      ? indiaCitiesByState[answers.contactState]
        ?? (indiaCitiesLoading ? [] : indianFallbackCitiesByState[answers.contactState] ?? [])
      : []
    : contactCitiesByCountry[answers.contactCountry];
  const contactCityNeedsState = answers.contactCountry === "India" && !answers.contactState;
  const contactCityValue = answers.contactCity === "__other__" ? answers.otherContactCity : answers.contactCity;
  useEffect(() => {
    let active = true;
    void fetch("/api/professional-application/captcha-config", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("CAPTCHA configuration is unavailable.");
        const result = await response.json() as { testMode?: unknown };
        if (typeof result.testMode !== "boolean") throw new Error("CAPTCHA configuration is invalid.");
        if (active) setCaptchaTestMode(result.testMode);
      })
      .catch(() => {
        if (active) {
          setCaptchaTestMode(false);
        }
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (answers.contactCountry !== "India" || Object.keys(indiaCitiesByState).length > 0) return;

    let active = true;
    void fetch("https://raw.githubusercontent.com/nshntarora/Indian-Cities-JSON/master/cities.json")
      .then(async (response) => {
        if (!response.ok) throw new Error("City list unavailable");
        const rows: unknown = await response.json();
        if (!Array.isArray(rows)) throw new Error("City list is invalid");

        const byState: Record<string, string[]> = {};
        for (const row of rows) {
          if (
            typeof row === "object" &&
            row !== null &&
            "state" in row &&
            "name" in row &&
            typeof row.state === "string" &&
            typeof row.name === "string" &&
            row.state.trim() &&
            row.name.trim()
          ) {
            (byState[row.state] ??= []).push(row.name);
          }
        }
        for (const state of Object.keys(byState)) {
          byState[state] = [...new Set(byState[state])].sort((a, b) => a.localeCompare(b));
        }
        if (Object.keys(byState).length === 0) throw new Error("City list is empty");
        if (active) {
          setIndiaCitiesLoadFailed(false);
          setIndiaCitiesByState(byState);
        }
      })
      .catch(() => {
        if (active) setIndiaCitiesLoadFailed(true);
      });

    return () => {
      active = false;
    };
  }, [answers.contactCountry, indiaCitiesByState]);

  useEffect(() => {
    if (previousStep.current !== step) {
      previousStep.current = step;
      requestAnimationFrame(() => formTop.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }, [step]);

  useEffect(() => () => {
    cameraRequestId.current += 1;
    cameraStream.current?.getTracks().forEach((track) => track.stop());
    cameraStream.current = null;
    if (photoPreviewObjectUrl.current) URL.revokeObjectURL(photoPreviewObjectUrl.current);
    if (cvPreviewObjectUrl.current) URL.revokeObjectURL(cvPreviewObjectUrl.current);
  }, []);

  useEffect(() => {
    if (cameraVideo.current && cameraStream.current) {
      cameraVideo.current.srcObject = cameraStream.current;
    }
  }, [cameraActive]);

  function stopCamera() {
    cameraRequestId.current += 1;
    cameraStream.current?.getTracks().forEach((track) => track.stop());
    cameraStream.current = null;
    setCameraActive(false);
  }

  function setSelectedPhoto(photo: File | null) {
    closeAttachmentPreview();
    if (photoPreviewObjectUrl.current) URL.revokeObjectURL(photoPreviewObjectUrl.current);
    photoPreviewObjectUrl.current = photo ? URL.createObjectURL(photo) : "";
    setPhotoPreviewUrl(photoPreviewObjectUrl.current);
    setProfilePhoto(photo);
  }

  function closeAttachmentPreview() {
    if (cvPreviewObjectUrl.current) URL.revokeObjectURL(cvPreviewObjectUrl.current);
    cvPreviewObjectUrl.current = "";
    setCvPreviewUrl("");
    setAttachmentPreview(null);
  }

  function toggleAttachmentPreview(target: "photo" | "cv") {
    if (attachmentPreview === target) {
      closeAttachmentPreview();
      return;
    }

    closeAttachmentPreview();
    if (target === "cv" && file) {
      cvPreviewObjectUrl.current = URL.createObjectURL(file);
      setCvPreviewUrl(cvPreviewObjectUrl.current);
    }
    setAttachmentPreview(target);
  }

  function moveToStep(target: number) {
    if (target !== 3) stopCamera();
    setStep(target);
  }

  async function startCamera() {
    setPhotoError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setPhotoError("Camera access is unavailable in this browser. Upload a photo instead.");
      return;
    }

    const requestId = ++cameraRequestId.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      if (requestId !== cameraRequestId.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraStream.current = stream;
      setCameraActive(true);
    } catch {
      if (requestId === cameraRequestId.current) {
        setPhotoError("Camera permission was denied or no camera is available. You can upload a photo instead.");
      }
    }
  }

  function capturePhoto() {
    const video = cameraVideo.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setPhotoError("The camera is not ready yet. Please wait and try again.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setPhotoError("The photo could not be captured. Please upload a photo instead.");
      return;
    }
    context.drawImage(video, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) {
        setPhotoError("The photo could not be prepared. Please try again or upload a photo.");
        return;
      }
      setPhotoError("");
      setSelectedPhoto(new File([blob], "profile-photo.jpg", { type: "image/jpeg" }));
      stopCamera();
    }, "image/jpeg", 0.9);
  }

  function updatePhoto(event: ChangeEvent<HTMLInputElement>) {
    const nextPhoto = event.target.files?.[0];
    if (!nextPhoto) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(nextPhoto.type) ||
      nextPhoto.size < 1 ||
      nextPhoto.size > 5 * 1024 * 1024
    ) {
      closeAttachmentPreview();
      setPhotoError("Choose a JPG, PNG or WEBP image no larger than 5 MB.");
      event.target.value = "";
      return;
    }
    setPhotoError("");
    setSelectedPhoto(nextPhoto);
    stopCamera();
  }

  function update<K extends keyof Answers>(key: K, value: Answers[K]) {
    setAnswers((current) => ({ ...current, [key]: value }));
    setErrors((current) => { const next = { ...current }; delete next[key]; return next; });
    setStatus("");
  }

  function updateExperienceYears(value: string) {
    update("exactYears", value);
    update("experienceBand", experienceBandForYears(value));
  }

  function setCountrySearch(kind: "preferred" | "market" | "current", value: string) {
    if (kind === "preferred") {
      setPreferredCountryInput(value);
      const found = countries.find((country) => country.label.toLowerCase() === value.trim().toLowerCase());
      setAnswers((current) => ({ ...current, preferredCountry: found?.code || "", preferredRegion: found?.region || "", preferredState: "" }));
      setErrors((current) => { const next = { ...current }; delete next.preferredCountry; delete next.preferredRegion; delete next.preferredState; return next; });
    } else if (kind === "market") {
      setMarketCountryInput(value);
      const found = countries.find((country) => country.label.toLowerCase() === value.trim().toLowerCase());
      setAnswers((current) => ({ ...current, marketCountry: found?.code || "" }));
      setErrors((current) => { const next = { ...current }; delete next.marketCountry; return next; });
    } else {
      setCurrentCountryInput(value);
      const found = countries.find((country) => country.label.toLowerCase() === value.trim().toLowerCase());
      setAnswers((current) => ({ ...current, currentCountry: found?.code || "" }));
      setErrors((current) => { const next = { ...current }; delete next.currentCountry; return next; });
      setStatus("");
    }
  }

  function toggleCode(key: "specialisations" | "backgroundCodes", code: string) {
    const current = answers[key];
    const next = current.includes(code) ? current.filter((item) => item !== code) : [...current, code];
    update(key, next);
  }

  function changeCategory(value: string) {
    setAnswers((current) => ({ ...current, category: value, hierarchy: "", position: "", marketCountry: "", specialisations: [], engagementType: "" }));
    setMarketCountryInput(""); setErrors({}); setStatus("");
  }

  function changeHierarchy(value: string) {
    setAnswers((current) => ({ ...current, hierarchy: value, position: "", specialisations: [], engagementType: "" }));
    setErrors({}); setStatus("");
  }

  function changePosition(value: string) {
    setAnswers((current) => ({ ...current, position: value, specialisations: [], engagementType: "" }));
    setErrors({}); setStatus("");
  }

  function updateUpload(event: ChangeEvent<HTMLInputElement>) {
    const nextFile = event.target.files?.[0];
    if (!nextFile) return;
    const extension = nextFile.name.split(".").pop()?.toLowerCase();
    if (!extension || !["pdf", "doc", "docx"].includes(extension)) {
      closeAttachmentPreview();
      setFileError("Upload a PDF, DOC or DOCX file."); setFile(null); event.target.value = ""; return;
    }
    if (nextFile.size <= 0 || nextFile.size > maxFileBytes) {
      closeAttachmentPreview();
      setFileError(`Choose a file no larger than ${Math.floor(maxFileBytes / (1024 * 1024))} MB.`); setFile(null); event.target.value = ""; return;
    }
    closeAttachmentPreview();
    setFile(nextFile); setFileError(""); setErrors((current) => { const next = { ...current }; delete next.cv; return next; });
  }

  function validateStep(target: number): FormErrors {
    const next: FormErrors = {};
    const requireValue = (key: keyof Answers, label: string) => { if (!text(String(answers[key] ?? ""))) next[key] = `${label} is required.`; };
    if (target === 0) {
      requireValue("applicantName", "Full name");
      if (!emailIsValid(answers.email)) next.email = "Enter a valid email address.";
      requireValue("contactCountry", "Country");
      requireValue("contactState", "State or province");
      if (answers.contactCity === "__other__") requireValue("otherContactCity", "City"); else requireValue("contactCity", "City");
      if (answers.backgroundCodes.length === 0) next.backgroundCodes = "Select at least one professional background.";
      if (answers.backgroundCodes.includes("PQ-17") && text(answers.otherBackground).length < 3) next.otherBackground = "Please specify your professional background.";
      if (registrationRequired && !text(answers.registrationType)) next.registrationType = "Enter your professional registration or enrolment type.";
      if (registrationRequired && !text(answers.issuingBody)) next.issuingBody = "Enter the professional body or authority.";
      if (registrationRequired && !text(answers.registrationJurisdiction)) next.registrationJurisdiction = "Enter the jurisdiction for this registration.";
    }
    if (target === 1) {
      requireValue("category", "Category");
      requireValue("hierarchy", "Hierarchy");
      requireValue("position", "Applied position");
      if (category === "GN") requireValue("marketCountry", "Country or market for this application");
      if (answers.position && !selectedPosition) next.position = "Choose a position available in the selected category and hierarchy.";
    }
    if (target === 2) {
      if (text(currentCountryInput) && !answers.currentCountry) next.currentCountry = "Choose a country from the list.";
      if (text(answers.currentCity) && !answers.currentCountry) next.currentCountry = "Choose a current country when entering a current city.";
      requireValue("exactYears", "Years of experience");
      if (answers.exactYears !== "" && (!Number.isFinite(Number(answers.exactYears)) || Number(answers.exactYears) < 0 || Number(answers.exactYears) > 60)) next.exactYears = "Enter a number from 0 to 60 years.";
      requireValue("preferredCountry", "Country"); requireValue("preferredRegion", "Region"); requireValue("preferredCity", "City");
      if (needsSubdivision) requireValue("preferredState", "State or province");
      if (preferredCountry && answers.preferredRegion !== preferredCountry.region) next.preferredRegion = "Select the region associated with the preferred country.";
      if (subdivisionsFromIndia && answers.preferredState && !indianStates.includes(answers.preferredState)) next.preferredState = "Choose a state or union territory from the list.";
      requireValue("engagementType", "Engagement type");
      if (answers.engagementType && !engagementChoices.some((option) => option.code === answers.engagementType)) next.engagementType = "Choose an engagement type available for this application.";
    }
    if (target === 3) {
      if (!file) next.cv = "Upload your professional CV or profile.";
      if (answers.profileUrl) {
        try { const url = new URL(answers.profileUrl); if (!['http:', 'https:'].includes(url.protocol)) next.profileUrl = "Enter an http or https profile URL."; }
        catch { next.profileUrl = "Enter a valid professional profile URL."; }
      }
    }
    if (target === 4) {
      if (!answers.declarationAccepted) next.declarationAccepted = "Confirm the applicant declaration to continue.";
      if (!answers.privacyConsentAccepted) next.privacyConsentAccepted = "Accept the privacy policy to submit this application.";
    }
    return next;
  }

  function continueToNext() {
    const nextErrors = validateStep(step);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    moveToStep(Math.min(step + 1, applicationSteps.length - 1));
    setStatus("");
  }

  function validateAll() {
    const all: FormErrors = {};
    for (let current = 0; current < applicationSteps.length; current++) Object.assign(all, validateStep(current));
    return all;
  }

  function editStep(target: number) {
    moveToStep(target); setErrors({}); setStatus("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInFlight.current) return;
    const form = event.currentTarget;
    const nextErrors = validateAll();
    setErrors(nextErrors);
    const firstInvalidStep = applicationSteps.findIndex((_, index) => Object.keys(validateStep(index)).length > 0);
    if (firstInvalidStep >= 0) { moveToStep(firstInvalidStep); return; }
    if (!file) return;

    const chosenCategory = categories.find((item) => item.code === answers.category);
    const chosenHierarchy = hierarchyOptions.find((item) => item.value === answers.hierarchy);
    const role = positionsFor(category as CategoryCode, answers.hierarchy).find((item) => item.code === answers.position);
    const chosenMarket = getCountry(answers.marketCountry);
    const selectedBackgrounds = backgrounds.filter((item) => answers.backgroundCodes.includes(item.code));
    const selectedSpecialisations = specializationOptions.filter((item) => answers.specialisations.includes(item.code));
    const experience = experienceBands.find((item) => item.code === answers.experienceBand);
    const engagement = engagementChoices.find((item) => item.code === answers.engagementType);
    if (!chosenCategory || !chosenHierarchy || !role || !experience || !engagement) { setStatus("Some selections changed. Review the earlier steps and try again."); return; }

    const application = {
      applicant: { fullName: text(answers.applicantName), email: text(answers.email), phone: text(answers.phone) ? `${phoneDialCode} ${text(answers.phone)}` : undefined, country: text(answers.contactCountry), stateOrProvince: text(answers.contactState), city: text(contactCityValue) },
      category: { code: chosenCategory.code, label: chosenCategory.label },
      hierarchy: { code: chosenHierarchy.code, label: chosenHierarchy.label },
      position: { code: role.code, label: positionDisplayLabel(role, chosenMarket?.label), seniorReviewRequired: isSeniorReview(role) },
      applicationMarket: chosenMarket ? { countryCode: chosenMarket.code, country: chosenMarket.label } : undefined,
      specialisations: selectedSpecialisations.map(({ code, label }) => ({ code, label })),
      professionalBackgrounds: selectedBackgrounds.map(({ code, label }) => ({ code, label })),
      otherProfessionalBackground: answers.backgroundCodes.includes("PQ-17") ? text(answers.otherBackground) : undefined,
      registration: registrationVisible ? {
        type: text(answers.registrationType) || undefined,
        number: text(answers.registrationNumber) || undefined,
        issuingBody: text(answers.issuingBody) || undefined,
        jurisdiction: text(answers.registrationJurisdiction) || undefined,
        additionalDetails: text(answers.registrationDetails) || undefined,
      } : undefined,
      experience: { code: experience.code, label: experience.label, indicativeFit: experience.fit, exactYears: answers.exactYears === "" ? undefined : Number(answers.exactYears) },
      preferredLocation: { countryCode: preferredCountry?.code, country: preferredCountry?.label, region: answers.preferredRegion, stateOrProvince: text(answers.preferredState) || undefined, city: text(answers.preferredCity) },
      currentLocation: answers.currentCountry ? { countryCode: currentCountry?.code, country: currentCountry?.label, city: text(answers.currentCity) || undefined } : undefined,
      engagement: { code: engagement.code, label: engagement.label },
      currentOrganisation: text(answers.currentOrganisation) || undefined,
      currentDesignation: text(answers.currentDesignation) || undefined,
      professionalProfileUrl: text(answers.profileUrl) || undefined,
      declarationAccepted: answers.declarationAccepted,
      privacyConsentAccepted: answers.privacyConsentAccepted,
      privacyPolicyPath: "/legal/privacy-policy",
    };

    const data = new FormData();
    data.set("application", JSON.stringify(application));
    data.set("website", form.querySelector<HTMLInputElement>('input[name="website"]')?.value || "");
    data.set("cv", file);
    if (profilePhoto) data.set("profilePhoto", profilePhoto);
    if (!submissionKey.current) submissionKey.current = crypto.randomUUID();
    data.set("submissionKey", submissionKey.current);
    submissionInFlight.current = true;
    setSubmitting(true); setStatus("");
    try {
      const verification = getEmailVerification(form);
      data.set("emailVerificationToken", verification.emailVerificationToken);
      data.set("humanVerificationToken", verification.humanVerificationToken);
      const response = await fetchWithCaptchaRetry(form, "/api/professional-application", { method: "POST", body: data });
      const result = await response.json() as { message?: string; applicationReference?: string };
      if (response.status !== 201 || !result.applicationReference) {
        setStatus(result.message || "We couldn't submit your application. Please review it and try again.");
        return;
      }
      notifyFormSubmission();
      form.reset();
      setAnswers(initialAnswers);
      setPhoneDialCode("+91");
      setStep(0);
      setErrors({});
      setFile(null);
      setSelectedPhoto(null);
      closeAttachmentPreview();
      setFileError("");
      setPhotoError("");
      setWebsite("");
      setPreferredCountryInput("");
      setMarketCountryInput("");
      setCurrentCountryInput("");
      setEmailVerified(false);
      setStatus("");
      if (cvInput.current) cvInput.current.value = "";
      if (photoInput.current) photoInput.current.value = "";
      stopCamera();
      setSuccessReference(result.applicationReference);
      submissionKey.current = "";
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "We couldn't connect to the application service. Your information is still here; please try again.");
    } finally {
      submissionInFlight.current = false;
      setSubmitting(false);
    }
  }

  const selectedHierarchy = hierarchyOptions.find((option) => option.value === answers.hierarchy);
  const selectedExperience = experienceBands.find((option) => option.code === answers.experienceBand);
  const selectedEngagement = engagementChoices.find((option) => option.code === answers.engagementType);
  const selectedProfessionalBackgrounds = backgrounds.filter((item) => answers.backgroundCodes.includes(item.code));
  const professionalBackgroundSummary = selectedProfessionalBackgrounds.length
    ? selectedProfessionalBackgrounds.map((item) => item.label).join(", ")
    : "Select one or more backgrounds";
  const error = (key: keyof Answers | "cv") => errors[key] ? <span id={`${key}-error`} className={styles.errorText} role="alert">{errors[key]}</span> : null;
  const label = (key: keyof Answers, message: string) => errors[key] ? { "aria-invalid": true as const, "aria-describedby": `${key}-error`, title: message } : {};
  const countryOptions = <datalist id={countriesListId}>{countries.map((country) => <option key={country.code} value={country.label} />)}</datalist>;

  if (successReference) return <section className={styles.successPanel} role="status" aria-labelledby="application-received"><span className={styles.successIcon}><Icon name="check" /></span><span className={styles.eyebrow}>Application received</span><h2 id="application-received">Thank you for sharing your profile.</h2><p>Your application has been received for review. This submission does not constitute an offer, appointment or professional designation.</p><div className={styles.reference}>Application reference <strong>{successReference}</strong></div><Link href={successHref}>{successLabel} <Icon name="arrow" /></Link></section>;

  return <section className={styles.formShell} aria-labelledby="form-step-title">
    <aside className={styles.formIntro} aria-label="About the professional network"><div className={styles.introImage}><Image src="/join-professional-network-hero.png" alt="Professionals looking out across a global business city" fill sizes="(max-width: 850px) 100vw, 32vw" priority /></div><div className={styles.introContent}><span className={styles.eyebrow}>Professional network</span><h2>Expertise moves business forward.</h2><p>Share your experience and areas of practice to explore where your expertise can make an impact.</p><span className={styles.introAccent}>A global network. A stronger future.</span></div></aside>
    <div className={styles.formColumn} ref={formTop}>
      <ol className={styles.progress} aria-label="Application progress">{applicationSteps.map((title, index) => <li key={title} aria-current={index === step ? "step" : undefined} className={index === step ? styles.currentStep : index < step ? styles.completedStep : ""}><span>{String(index + 1).padStart(2, "0")}</span><strong>{title}</strong></li>)}</ol>
      <form id="application-form" className={styles.applicationForm} onSubmit={submit}>
        <input className={styles.honeypot} type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(event) => setWebsite(event.target.value)} />
        
        {countryOptions}<div className={styles.stepHeading}><span>Step {step + 1} of {applicationSteps.length}</span><h2 id="form-step-title">{step === 0 ? "Contact information" : step === 4 ? "Review, Edit, and Declaration" : applicationSteps[step]}</h2></div>

        {step === 1 && <div className={styles.fieldStack}>
          <div className={styles.pathwayGrid}>
            <label className={styles.field}><span>Category / Pillar <b>*</b></span><select value={answers.category} onChange={(event) => changeCategory(event.target.value)} {...label("category", "Category is required.")}><option value="">* Choose a professional pathway</option>{categories.map((item) => <option key={item.code} value={item.code}>{item.label} ({item.code})</option>)}</select>{error("category")}</label>
            <label className={styles.field}><span>Hierarchy <b>*</b></span><select value={answers.hierarchy} disabled={!category} onChange={(event) => changeHierarchy(event.target.value)} {...label("hierarchy", "Hierarchy is required.")}><option value="">{category ? "* Choose a hierarchy" : "Choose a category first"}</option>{hierarchyOptions.map((item) => <option key={item.value} value={item.value}>{item.label} ({item.code})</option>)}</select>{error("hierarchy")}</label>
            <label className={styles.field}><span>Applied Position <b>*</b></span><select value={answers.position} disabled={!answers.hierarchy} onChange={(event) => changePosition(event.target.value)} {...label("position", "Position is required.")}><option value="">{answers.hierarchy ? "* Choose a position" : "Choose a hierarchy first"}</option>{roleOptions.map((item) => <option key={item.code} value={item.code}>{positionDisplayLabel(item, marketCountry?.label)}</option>)}</select>{error("position")}</label>
            {selectedPosition && <details className={styles.multiSelectDropdown}>
              <summary className={styles.multiSelectSummary}>
                <span className={styles.multiSelectValue}>{answers.specialisations.length ? `${answers.specialisations.length} selected` : "Select specialisations"}</span>
              </summary>
              <div className={styles.multiSelectMenu}>
                <div className={styles.backgroundOptions} role="group" aria-label="Specialisations">
                  {specializationOptions.length ? specializationOptions.map((item) => (
                    <label className={styles.backgroundOption} key={item.code}>
                      <input type="checkbox" checked={answers.specialisations.includes(item.code)} onChange={() => toggleCode("specialisations", item.code)} />
                      <span>{item.label}</span>
                    </label>
                  )) : <p>No specialisations available for this position.</p>}
                </div>
                {answers.specialisations.length > 0 && <button type="button" className={styles.clearSelection} onClick={() => update("specialisations", [])}>Clear selected specialisations</button>}
              </div>
            </details>}
          </div>
          {selectedPosition?.dynamicCountry && <div className={styles.field}><label className={styles.visuallyHidden} htmlFor="market-country">Country for this position <b>*</b></label><input id="market-country" list={countriesListId} value={marketCountryInput || marketCountry?.label || ""} onChange={(event) => setCountrySearch("market", event.target.value)} placeholder="* Select a country" aria-invalid={Boolean(errors.marketCountry)} aria-describedby={errors.marketCountry ? "marketCountry-error" : undefined} />{error("marketCountry")}<small>Position title: {positionDisplayLabel(selectedPosition, marketCountry?.label)}</small></div>}
          {category === "GN" && selectedPosition && !selectedPosition.dynamicCountry && <div className={styles.field}><label className={styles.visuallyHidden} htmlFor="market-country">Country or market this application relates to <b>*</b></label><input id="market-country" list={countriesListId} value={marketCountryInput || marketCountry?.label || ""} onChange={(event) => setCountrySearch("market", event.target.value)} placeholder="Search or select a country" aria-invalid={Boolean(errors.marketCountry)} aria-describedby={errors.marketCountry ? "marketCountry-error" : undefined} />{error("marketCountry")}</div>}
        </div>}

        {step === 0 && <div className={styles.fieldStack}>
          <div className={styles.fieldGrid}>
            <label className={styles.field}><span>Full name <b>*</b></span><input autoComplete="name" maxLength={120} value={answers.applicantName} placeholder="* Enter your full name" onChange={(event) => update("applicantName", event.target.value)} {...label("applicantName", "Full name is required.")} />{error("applicantName")}</label>
            <label className={styles.field}><span>Email address <b>*</b></span><input type="email" autoComplete="email" maxLength={180} value={answers.email} placeholder="* Enter your email address" onChange={(event) => update("email", event.target.value)} {...label("email", "A valid email is required.")} />{error("email")}</label>
          </div>
          <div className={styles.fieldGrid}>
            <label className={styles.field}><span>Country <b>*</b></span><select value={answers.contactCountry} onChange={(event) => { update("contactCountry", event.target.value); update("contactState", ""); update("contactCity", ""); update("otherContactCity", ""); }} {...label("contactCountry", "Country is required.")}><option value="">* Select your country</option>{countries.map((country) => <option key={country.code} value={country.label}>{country.label}</option>)}</select>{error("contactCountry")}</label>
            <label className={styles.field}><span>Phone number <em>Optional</em></span><div className={styles.phoneField}><CountryCodeSelector value={phoneDialCode} onChange={setPhoneDialCode} className={styles.phoneCodeControl} size="large" /><input type="tel" autoComplete="tel-national" maxLength={35} value={answers.phone} placeholder="Enter your phone number" onChange={(event) => update("phone", event.target.value)} /></div></label>
          </div>
          <div className={styles.fieldGrid}>
            <label className={styles.field}><span>State / Province <b>*</b></span>{countrySubdivisionOptions[answers.contactCountry] ? <select value={answers.contactState} onChange={(event) => { update("contactState", event.target.value); update("contactCity", ""); update("otherContactCity", ""); }} {...label("contactState", "State or province is required.")}><option value="">* Select state / province</option>{countrySubdivisionOptions[answers.contactCountry].map((state) => <option key={state}>{state}</option>)}</select> : <input value={answers.contactState} maxLength={120} onChange={(event) => update("contactState", event.target.value)} placeholder="* Enter state or province" {...label("contactState", "State or province is required.")} />}{error("contactState")}</label>
            <label className={styles.field}><span>City <b>*</b></span>{contactCityOptions ? <><select value={answers.contactCity} disabled={contactCityNeedsState || indiaCitiesLoading} onChange={(event) => update("contactCity", event.target.value)} {...label("contactCity", "City is required.")}><option value="">{contactCityNeedsState ? "Select a state first" : indiaCitiesLoading ? "Loading cities..." : "* Select city"}</option>{contactCityOptions.map((city) => <option key={city}>{city}</option>)}<option value="__other__">My city is not listed</option></select>{answers.contactCity === "__other__" && <input aria-label="Enter your city" aria-invalid={Boolean(errors.otherContactCity)} aria-describedby={errors.otherContactCity ? "otherContactCity-error" : undefined} value={answers.otherContactCity} maxLength={120} onChange={(event) => update("otherContactCity", event.target.value)} placeholder="* Enter your city" />}</> : answers.contactCountry === "India" ? <select value={answers.contactCity} disabled onChange={(event) => update("contactCity", event.target.value)} aria-label="City, select a state first"><option value="">* Select a state first</option></select> : <input value={answers.contactCity} maxLength={120} onChange={(event) => update("contactCity", event.target.value)} placeholder="* Enter your city" {...label("contactCity", "City is required.")} />}{indiaCitiesLoadFailed && answers.contactCountry === "India" && answers.contactState && <small>City suggestions could not be loaded. You can enter your city manually.</small>}{error(answers.contactCity === "__other__" ? "otherContactCity" : "contactCity")}</label>
          </div>
          <fieldset className={styles.choiceFieldset} aria-describedby={errors.backgroundCodes ? "backgroundCodes-error" : undefined}>
            <legend>Professional Background / Qualification <b>*</b></legend>
            <details className={styles.backgroundDropdown}>
              <summary className={styles.backgroundDropdownSummary}><span>{professionalBackgroundSummary}</span></summary>
              <div className={styles.backgroundOptions} role="group" aria-label="Professional backgrounds">
                {backgrounds.map((item) => (
                  <label className={styles.backgroundOption} key={item.code}>
                    <input type="checkbox" checked={answers.backgroundCodes.includes(item.code)} onChange={() => toggleCode("backgroundCodes", item.code)} />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </details>
            {error("backgroundCodes")}
          </fieldset>
          {answers.backgroundCodes.includes("PQ-17") && <label className={styles.field}><span>Please specify your professional background <b>*</b></span><input value={answers.otherBackground} maxLength={180} placeholder="* Describe your professional background" onChange={(event) => update("otherBackground", event.target.value)} {...label("otherBackground", "Please provide a meaningful description.")} />{error("otherBackground")}</label>}
          {registrationVisible && <fieldset className={styles.registrationFieldset}><legend>Professional Registration / Enrolment / Membership </legend><div className={styles.fieldGrid}><label className={styles.field}><span>Registration / membership type {registrationRequired && <b>*</b>}</span><input value={answers.registrationType} maxLength={140} placeholder="* Registration or membership type" onChange={(event) => update("registrationType", event.target.value)} {...label("registrationType", "Registration type is required for this legal role.")} />{error("registrationType")}</label><label className={styles.field}><span>Registration or membership number <em>Optional</em></span><input value={answers.registrationNumber} maxLength={100} placeholder="Registration number" onChange={(event) => update("registrationNumber", event.target.value)} /></label><label className={styles.field}><span>Professional body or authority {registrationRequired && <b>*</b>}</span><input value={answers.issuingBody} maxLength={180} placeholder="* Professional body or authority" onChange={(event) => update("issuingBody", event.target.value)} {...label("issuingBody", "Professional body is required for this legal role.")} />{error("issuingBody")}</label><label className={styles.field}><span>Jurisdiction / issuing location {registrationRequired && <b>*</b>}</span><input value={answers.registrationJurisdiction} maxLength={120} placeholder="* Jurisdiction or issuing location" onChange={(event) => update("registrationJurisdiction", event.target.value)} {...label("registrationJurisdiction", "Registration jurisdiction is required for this legal role.")} />{error("registrationJurisdiction")}</label></div></fieldset>}
        </div>}

        {step === 2 && <div className={styles.fieldStack}>
          <div className={styles.subsection}><h3>Current professional details</h3></div>
          <div className={styles.fieldGrid}><label className={styles.field}><span>Current organisation <em>Optional</em></span><input autoComplete="organization" maxLength={180} value={answers.currentOrganisation} placeholder="Your current organisation" onChange={(event) => update("currentOrganisation", event.target.value)} /></label><label className={styles.field}><span>Current designation <em>Optional</em></span><input maxLength={180} value={answers.currentDesignation} placeholder="Your current designation" onChange={(event) => update("currentDesignation", event.target.value)} /></label></div>
          <div className={styles.subsection}><h3>Professional experience</h3></div>
          <div className={styles.fieldGrid}>
            <label className={styles.field}><span>Years of experience <b>*</b></span><input type="number" min="0" max="60" step="0.5" value={answers.exactYears} placeholder="* Enter your years of experience" onChange={(event) => updateExperienceYears(event.target.value)} {...label("exactYears", "Enter 0 to 60 years.")} />{error("exactYears")}{selectedExperience && <small>Indicative role fit: {selectedExperience.fit}.</small>}</label>
            <label className={styles.field}>Engagement / Association Type <b>*</b><select value={answers.engagementType} onChange={(event) => update("engagementType", event.target.value)} {...label("engagementType", "Choose an engagement type.")}><option value="">* Choose an engagement type</option>{engagementChoices.map((item) => <option key={item.code} value={item.code}>{item.code} · {item.label}</option>)}</select>{error("engagementType")}</label>
          </div>
          <div className={styles.subsection}><h3>Preferred professional location</h3></div>
          <div className={styles.fieldGrid}><label className={styles.field}>Country <b>*</b><input list={countriesListId} value={preferredCountryInput || preferredCountry?.label || ""} onChange={(event) => setCountrySearch("preferred", event.target.value)} placeholder="* Select your preferred country" {...label("preferredCountry", "Select a country from the list.")} />{error("preferredCountry")}</label><label className={styles.field}>Region / international region <b>*</b><select value={answers.preferredRegion} onChange={(event) => update("preferredRegion", event.target.value)} {...label("preferredRegion", "Choose a region.")}><option value="">* Select a region</option>{regions.map((region) => <option key={region} value={region}>{region}</option>)}</select>{error("preferredRegion")}</label>
            {countrySubdivisionOptions[preferredCountry?.label || ""] ? <label className={styles.field}>{preferredCountry?.label === "India" ? "State or union territory" : "State or province"} <b>*</b><select value={answers.preferredState} onChange={(event) => update("preferredState", event.target.value)} {...label("preferredState", "Choose a state or province.")}><option value="">* Select state / province</option>{countrySubdivisionOptions[preferredCountry?.label || ""].map((state) => <option key={state}>{state}</option>)}</select>{error("preferredState")}</label> : <label className={styles.field}>State or province {needsSubdivision && <b>*</b>}<input value={answers.preferredState} maxLength={120} onChange={(event) => update("preferredState", event.target.value)} placeholder={needsSubdivision ? "Enter state or province" : "If applicable"} {...label("preferredState", "State or province is required for this country.")} />{error("preferredState")}</label>}
            <label className={styles.field}>City <b>*</b><input autoComplete="address-level2" value={answers.preferredCity} placeholder="* Enter your city" maxLength={120} onChange={(event) => update("preferredCity", event.target.value)} {...label("preferredCity", "City is required.")} />{error("preferredCity")}</label></div>

        </div>}

        {step === 3 && <div className={styles.fieldStack}>
          <section className={styles.photoSection} aria-labelledby="profile-photo-title"><h3 id="profile-photo-title">Profile photo <span>Optional</span></h3><div className={styles.photoOptions}><div className={styles.photoCard}><h4>Take a live photo</h4>{cameraActive ? <><video ref={cameraVideo} autoPlay playsInline muted aria-label="Live camera preview" className={styles.cameraPreview} /><div className={styles.photoActions}><button type="button" onClick={capturePhoto}>Capture photo</button><button type="button" onClick={stopCamera}>Cancel</button></div></> : <button className={styles.photoChoice} type="button" onClick={startCamera}>Open camera</button>}</div><div className={styles.photoCard}><h4>Upload a photo</h4><input ref={photoInput} className={styles.visuallyHidden} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" onChange={updatePhoto} aria-label="Upload profile photo" /><button className={styles.photoChoice} type="button" onClick={() => photoInput.current?.click()}>Browse photos</button></div></div>{profilePhoto && <div className={styles.photoPreview}><Image src={photoPreviewUrl} alt="Selected profile photo preview" width={68} height={68} unoptimized /><span>{profilePhoto.name}</span><button type="button" onClick={() => { setSelectedPhoto(null); if (photoInput.current) photoInput.current.value = ""; }}>Remove photo</button></div>}{photoError && <p className={styles.errorText} role="alert">{photoError}</p>}</section>
          <label className={styles.field}>CV / Resume <b>*</b><span className={styles.uploadHint}>PDF, DOC or DOCX · Maximum {Math.max(1, Math.floor(maxFileBytes / (1024 * 1024)))} MB</span><input ref={cvInput} className={styles.visuallyHidden} type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={updateUpload} aria-invalid={Boolean(fileError || errors.cv)} aria-describedby={fileError || errors.cv ? "cv-error" : undefined} />{file ? <span className={styles.fileStatus}><Icon name="file" />{file.name}<button type="button" onClick={() => { closeAttachmentPreview(); setFile(null); setFileError(""); if (cvInput.current) cvInput.current.value = ""; }}>Remove</button></span> : <span className={styles.dropZone}><Icon name="upload" /><span>Drop your CV here or <strong>Browse files</strong></span></span>}{(fileError || errors.cv) && <span className={styles.errorText} id="cv-error" role="alert">{fileError || errors.cv}</span>}</label>
          <label className={styles.field}><span>Professional Profile URL <em>Optional</em></span><input type="url" inputMode="url" maxLength={500} placeholder="Add your LinkedIn profile URL here" value={answers.profileUrl} onChange={(event) => update("profileUrl", event.target.value)} {...label("profileUrl", "Enter a valid http or https URL.")} />{error("profileUrl")}</label>
        </div>}

        {step === 4 && <div className={styles.fieldStack}>
          <div className={styles.reviewHeading}><p>Review your application and edit any step before submitting.</p><span>{Boolean(selectedPosition && isSeniorReview(selectedPosition)) ? "Senior manual review flag: Yes" : "Senior manual review flag: No"}</span></div>
          <section className={styles.reviewGroup}><div><h3>Contact, background &amp; credentials</h3><button type="button" onClick={() => editStep(0)}>Edit</button></div><dl><dt>Full name</dt><dd>{answers.applicantName}</dd><dt>Email address</dt><dd>{answers.email}</dd><dt>Phone number</dt><dd>{answers.phone ? `${phoneDialCode} ${answers.phone}` : "Not provided"}</dd><dt>Country</dt><dd>{answers.contactCountry}</dd><dt>State / Province</dt><dd>{answers.contactState}</dd><dt>City</dt><dd>{contactCityValue}</dd><dt>Professional backgrounds</dt><dd>{listLabel(backgrounds, answers.backgroundCodes)}{answers.otherBackground ? ` — ${answers.otherBackground}` : ""}</dd>{registrationVisible && <><dt>Registration type</dt><dd>{answers.registrationType || "Not provided"}</dd><dt>Registration number</dt><dd>{answers.registrationNumber || "Not provided"}</dd><dt>Professional body</dt><dd>{answers.issuingBody || "Not provided"}</dd><dt>Jurisdiction</dt><dd>{answers.registrationJurisdiction || "Not provided"}</dd></>}</dl></section>
          <section className={styles.reviewGroup}><div><h3>Professional pathway</h3><button type="button" onClick={() => editStep(1)}>Edit</button></div><dl><dt>Category</dt><dd>{getOption(categories, answers.category)?.code} · {getOption(categories, answers.category)?.label}</dd><dt>Hierarchy</dt><dd>{selectedHierarchy?.code} · {selectedHierarchy?.label}</dd><dt>Applied position</dt><dd>{selectedPosition ? positionDisplayLabel(selectedPosition, marketCountry?.label) : ""}</dd>{marketCountry && <><dt>Market</dt><dd>{marketCountry.label}</dd></>}<dt>Specialisations</dt><dd>{listLabel(specializationOptions, answers.specialisations)}</dd></dl></section>
          <section className={styles.reviewGroup}><div><h3>Experience, location &amp; engagement</h3><button type="button" onClick={() => editStep(2)}>Edit</button></div><dl><dt>Experience</dt><dd>{selectedExperience?.code} · {selectedExperience?.label}{answers.exactYears ? ` · ${answers.exactYears} exact years` : ""}</dd><dt>Preferred location</dt><dd>{[preferredCountry?.label, answers.preferredRegion, answers.preferredState, answers.preferredCity].filter(Boolean).join(", ")}</dd>{currentCountry && <><dt>Current location</dt><dd>{[currentCountry.label, answers.currentCity].filter(Boolean).join(", ")}</dd></>}<dt>Engagement type</dt><dd>{selectedEngagement?.code} · {selectedEngagement?.label}</dd><dt>Current organisation</dt><dd>{answers.currentOrganisation || "Not provided"}</dd><dt>Current designation</dt><dd>{answers.currentDesignation || "Not provided"}</dd></dl></section>
          <section className={styles.reviewGroup}><div><h3>CV &amp; profile</h3><button type="button" onClick={() => editStep(3)}>Edit</button></div><dl><dt>Profile photo</dt><dd>{profilePhoto ? <>{profilePhoto.name} <button type="button" className={styles.previewButton} onClick={() => toggleAttachmentPreview("photo")}>{attachmentPreview === "photo" ? "Hide preview" : "Preview photo"}</button></> : "Not provided"}</dd><dt>CV / Resume</dt><dd>{file && <>{file.name} <button type="button" className={styles.previewButton} onClick={() => toggleAttachmentPreview("cv")}>{attachmentPreview === "cv" ? "Hide preview" : "Preview document"}</button></>}</dd><dt>Profile URL</dt><dd>{answers.profileUrl || "Not provided"}</dd></dl>
            {attachmentPreview === "photo" && profilePhoto && <div className={styles.attachmentPreview}><h4>Profile photo preview</h4><Image src={photoPreviewUrl} alt="Full preview of your selected profile photo" width={640} height={480} unoptimized /></div>}
            {attachmentPreview === "cv" && file && cvPreviewUrl && <div className={styles.attachmentPreview}><h4>CV / Resume preview</h4>{file.name.toLowerCase().endsWith(".pdf") ? <iframe className={styles.documentPreview} src={cvPreviewUrl} title={`PDF preview: ${file.name}`} /> : <p>This {file.name.toLowerCase().endsWith(".docx") ? "DOCX" : "DOC"} file cannot be displayed in the browser. <a href={cvPreviewUrl} download={file.name}>Download the document</a> to review it.</p>}</div>}
          </section>
          <p className={styles.declarationText}>{applicantDeclaration}</p>
          <label className={styles.consentCheck}><input type="checkbox" checked={answers.declarationAccepted} onChange={(event) => update("declarationAccepted", event.target.checked)} aria-invalid={Boolean(errors.declarationAccepted)} /> <span>I confirm the applicant declaration above. <b>*</b>{error("declarationAccepted")}</span></label>
          <label className={styles.consentCheck}><input type="checkbox" checked={answers.privacyConsentAccepted} onChange={(event) => update("privacyConsentAccepted", event.target.checked)} aria-invalid={Boolean(errors.privacyConsentAccepted)} /> <span>I have read the <Link href="/legal/privacy-policy" target="_blank" rel="noreferrer">Astronis Global Privacy Policy</Link> and consent to the handling of my application information for review. <b>*</b>{error("privacyConsentAccepted")}</span></label>
          <EmailOtpVerification
            emailAddress={answers.email}
            onVerificationChange={(verified) => {
              setEmailVerified(verified);
              if (verified) setStatus("");
            }}
            resetCaptchaOnSubmit={false}
            honeypot={false}
            captchaStaticImage
            captchaMode="invisible"
            captchaTestModeCheck
            captchaTestMode={captchaTestMode}
            captchaTestModeWidget
          />
        </div>}

        {status && <p className={styles.submitError} role="alert">{status}</p>}
        <div className={styles.controls}>{step > 0 && <button type="button" className={styles.backButton} onClick={() => { setStep((current) => current - 1); setErrors({}); setStatus(""); }}>Previous</button>}{step < applicationSteps.length - 1 ? <button type="button" className={styles.nextButton} onClick={continueToNext}>Continue <Icon name="arrow" /></button> : <button className={styles.nextButton} type="submit" disabled={submitting || !emailVerified}>{submitting ? "Submitting…" : "Submit Professional Application"}<Icon name="arrow" /></button>}</div>
      </form>
    </div>
  </section>;
}

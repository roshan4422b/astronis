"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./form-submission-notice.module.css";

type NoticeContent = {
  title: string;
  message: string;
};

type NoticeKind = "enquiry" | "subscription";

const notices: Record<NoticeKind, NoticeContent> = {
  enquiry: {
    title: "Thank you for reaching out",
    message: "Your form has been submitted successfully. Our team will review your details and connect with you as soon as possible.",
  },
  subscription: {
    title: "Thank you for subscribing",
    message: "Your subscription has been received. We look forward to sharing relevant insights and updates with you.",
  },
};

export function notifyFormSubmission(kind: NoticeKind = "enquiry") {
  window.dispatchEvent(new CustomEvent<NoticeContent>("astronis:form-submitted", { detail: notices[kind] }));
}

export default function FormSubmissionNotice() {
  const [notice, setNotice] = useState<NoticeContent | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const handleSubmission = (event: Event) => {
      const { detail } = event as CustomEvent<NoticeContent>;
      setNotice(detail);
    };
    window.addEventListener("astronis:form-submitted", handleSubmission);
    return () => window.removeEventListener("astronis:form-submitted", handleSubmission);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (notice && dialog && !dialog.open) dialog.showModal();
  }, [notice]);

  function closeNotice() {
    dialogRef.current?.close();
    setNotice(null);
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby="form-submission-title"
      aria-describedby="form-submission-message"
      onClose={() => setNotice(null)}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeNotice();
      }}
    >
      {notice ? (
        <div className={styles.card}>
          <button className={styles.close} type="button" onClick={closeNotice} aria-label="Close confirmation">×</button>
          <span className={styles.check} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="m5 12.5 4.5 4.5L19 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <p className={styles.eyebrow}>Submission received</p>
          <h2 id="form-submission-title">{notice.title}</h2>
          <p className={styles.message} id="form-submission-message">{notice.message}</p>
          <button className={styles.confirm} type="button" onClick={closeNotice}>Continue</button>
        </div>
      ) : null}
    </dialog>
  );
}

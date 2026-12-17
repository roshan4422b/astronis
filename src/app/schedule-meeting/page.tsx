"use client";

import { useState } from "react";
import ScheduleMeetingModal from "../_components/schedule-meeting-modal";
import styles from "./schedule-meeting.module.css";

export default function ScheduleMeetingPage() {
  const [open, setOpen] = useState(true);
  const [shareStatus, setShareStatus] = useState("");

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareStatus("Link copied");
    } catch {
      setShareStatus("Copy this page URL from your browser");
    }
  }

  async function sharePage() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "Schedule a Consultation | Astronis Global",
          url: window.location.href,
        });
        setShareStatus("Share opened");
        return;
      } catch {
        return;
      }
    }
    await copyLink();
  }

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>ASTRONIS GLOBAL · CONSULTATION</p>
          <h1>Schedule a meeting with our experts</h1>
          <p>Discuss your business, legal, regulatory and advisory requirements with Astronis Global.</p>
          <div className={styles.actions}>
            <button type="button" className={styles.primary} onClick={() => setOpen(true)}>Schedule Meeting</button>
            <button type="button" className={styles.secondary} onClick={sharePage}>Share</button>
            <button type="button" className={styles.secondary} onClick={copyLink}>Copy Link</button>
          </div>
          {shareStatus && <p className={styles.status} role="status">{shareStatus}</p>}
        </div>
      </section>
      <section className={styles.info}>
        <article><strong>Focused consultation</strong><p>Connect with professionals for practical, multidisciplinary guidance.</p></article>
        <article><strong>Flexible scheduling</strong><p>Select your preferred date, time and meeting mode.</p></article>
        <article><strong>Clear next steps</strong><p>Our team confirms availability and coordinates the meeting details.</p></article>
      </section>
      <ScheduleMeetingModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

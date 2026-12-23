"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { getWhatsAppUrl } from "@/lib/admin/whatsapp";
import { AccessibleDialog, AdminEmailDialog } from "../_components/admin-engagement";
import {
  AdminIcon,
  DataTable,
  EmptyState,
  FilterDropdown,
  Pagination,
  SearchInput,
  StatCard,
  StatusBadge,
} from "../_components/admin-ui";
import styles from "./professional-applications.module.css";

export type ProfessionalApplicationStatus = "submitted" | "in_review" | "accepted" | "rejected";

export type ProfessionalApplication = {
  id: string;
  application_reference: string;
  applicant_name: string;
  applicant_email: string;
  category_code: string;
  hierarchy_code: string;
  position_code: string;
  experience_code: string;
  preferred_location: string;
  status: ProfessionalApplicationStatus;
  application_data: Record<string, unknown>;
  cv_filename: string;
  profile_photo_filename: string | null;
  created_at: string;
};

type FileLinks = { cvUrl: string; profilePhotoUrl: string };

const statuses: ProfessionalApplicationStatus[] = ["submitted", "in_review", "accepted", "rejected"];
const statusLabels: Record<ProfessionalApplicationStatus, string> = {
  submitted: "Submitted",
  in_review: "In review",
  accepted: "Accepted",
  rejected: "Rejected",
};
const pageSize = 10;

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function displayDate(value: string) {
  const date = new Date(value);
  return !value || Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
}

function dateValue(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export default function ProfessionalApplicationsManagement({
  initialApplications,
}: {
  initialApplications: ProfessionalApplication[];
}) {
  const [applications, setApplications] = useState(initialApplications);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All statuses");
  const [dateFilter, setDateFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ProfessionalApplication | null>(null);
  const [emailApplication, setEmailApplication] = useState<ProfessionalApplication | null>(null);
  const [draftStatus, setDraftStatus] = useState<ProfessionalApplicationStatus>("submitted");
  const [detailNotice, setDetailNotice] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [fileLinks, setFileLinks] = useState<FileLinks | null>(null);
  const [filesLoading, setFilesLoading] = useState(false);
  const [filesError, setFilesError] = useState("");
  const [notice, setNotice] = useState("");
  const [deletingId, setDeletingId] = useState("");
  const fileRequest = useRef<AbortController | null>(null);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return applications.filter((application) => {
      const searchable = [
        application.application_reference,
        application.applicant_name,
        application.applicant_email,
        application.category_code,
        application.hierarchy_code,
        application.position_code,
        application.experience_code,
        application.preferred_location,
      ].join(" ").toLowerCase();
      return (!search || searchable.includes(search))
        && (statusFilter === "All statuses" || application.status === statusFilter)
        && (!dateFilter || dateValue(application.created_at) === dateFilter);
    });
  }, [applications, dateFilter, query, statusFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageApplications = filtered.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => () => fileRequest.current?.abort(), []);

  function closeDetails() {
    fileRequest.current?.abort();
    fileRequest.current = null;
    setSelected(null);
    setFilesLoading(false);
  }

  function openDetails(application: ProfessionalApplication) {
    fileRequest.current?.abort();
    const controller = new AbortController();
    fileRequest.current = controller;
    setSelected(application);
    setDraftStatus(application.status);
    setDetailNotice("");
    setFilesLoading(true);
    setFilesError("");
    setFileLinks(null);
    void (async () => {
      try {
        const response = await fetch(`/api/admin/professional-applications/${encodeURIComponent(application.id)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const result = await response.json() as FileLinks & { error?: string };
        if (!response.ok) throw new Error(result.error || "Secure file links could not be created.");
        setFileLinks({ cvUrl: result.cvUrl, profilePhotoUrl: result.profilePhotoUrl });
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setFilesError(error instanceof Error ? error.message : "Secure file links could not be created.");
      } finally {
        if (!controller.signal.aborted) setFilesLoading(false);
      }
    })();
  }

  async function saveStatus() {
    if (!selected || savingStatus || selected.status === draftStatus) return;
    setSavingStatus(true);
    setDetailNotice("");
    try {
      const response = await fetch(`/api/admin/professional-applications/${encodeURIComponent(selected.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: draftStatus }),
      });
      const result = await response.json() as { error?: string; record?: { status: ProfessionalApplicationStatus } };
      if (!response.ok || !result.record) throw new Error(result.error || "Application status could not be updated.");
      const updatedStatus = result.record.status;
      setApplications((current) => current.map((item) => item.id === selected.id
        ? { ...item, status: updatedStatus }
        : item));
      setSelected((current) => current ? { ...current, status: updatedStatus } : current);
      setDetailNotice(`Application status changed to ${statusLabels[updatedStatus]}.`);
    } catch (error) {
      setDetailNotice(error instanceof Error ? error.message : "Application status could not be updated.");
    } finally {
      setSavingStatus(false);
    }
  }

  async function deleteApplication(application: ProfessionalApplication) {
    if (!window.confirm(`Permanently delete application ${application.application_reference}? This cannot be undone.`)) return;
    setDeletingId(application.id);
    setNotice("");
    try {
      const response = await fetch(`/api/admin/professional-applications/${encodeURIComponent(application.id)}`, { method: "DELETE" });
      const result = await response.json() as { error?: string; warning?: string };
      if (!response.ok) throw new Error(result.error || "Application could not be deleted.");
      setApplications((current) => current.filter((item) => item.id !== application.id));
      setPage(1);
      setSelected((current) => current?.id === application.id ? null : current);
      setEmailApplication((current) => current?.id === application.id ? null : current);
      setNotice(result.warning || `Application ${application.application_reference} was deleted.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Application could not be deleted.");
    } finally {
      setDeletingId("");
    }
  }

  async function sendApplicationEmail(
    applicationId: string,
    subject: string,
    message: string,
    attachments: File[],
  ): Promise<string | null> {
    const form = new FormData();
    form.set("subject", subject);
    form.set("message", message);
    attachments.forEach((file) => form.append("attachments", file, file.name));
    try {
      const response = await fetch(`/api/admin/professional-applications/${encodeURIComponent(applicationId)}/email`, {
        method: "POST",
        body: form,
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Email could not be sent.");
      setNotice("Email sent to the applicant.");
      return null;
    } catch (error) {
      const messageText = error instanceof Error ? error.message : "Email could not be sent.";
      setNotice(messageText);
      return messageText;
    }
  }

  const rows: ReactNode[][] = pageApplications.map((application) => {
    const applicantData = application.application_data.applicant;
    const phone = applicantData && typeof applicantData === "object" && !Array.isArray(applicantData)
      && "phone" in applicantData
      ? text(applicantData.phone)
      : "";
    const whatsappUrl = getWhatsAppUrl(phone, `Hello ${application.applicant_name}, I am contacting you regarding your professional application ${application.application_reference}.`);
    return [
      <span className={styles.primaryCell} key="reference">
        <strong>{application.application_reference}</strong>
        <small>{displayDate(application.created_at)}</small>
      </span>,
      <span className={styles.applicantCell} key="applicant">
        <strong>{application.applicant_name}</strong>
        <span>{application.applicant_email}</span>
      </span>,
      <span className={styles.pathwayCell} key="pathway">
        <strong>{application.category_code} / {application.hierarchy_code}</strong>
        <span>{application.position_code}</span>
      </span>,
      <StatusBadge key="status" status={statusLabels[application.status]} />,
      <div className="admin-row-actions" key="actions">
        <button type="button" aria-label={`View application ${application.application_reference}`} title="View application" onClick={() => openDetails(application)}><AdminIcon name="eye" size={16} /></button>
        <button type="button" aria-label={`Email ${application.applicant_name}`} title="Email applicant" onClick={() => setEmailApplication(application)}><AdminIcon name="mail" size={16} /></button>
        {whatsappUrl
          ? <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${application.applicant_name}`} title="WhatsApp applicant"><AdminIcon name="whatsapp" size={16} /></a>
          : <button type="button" disabled aria-label="WhatsApp unavailable" title="Applicant phone number is unavailable"><AdminIcon name="whatsapp" size={16} /></button>}
        <button type="button" aria-label={`Edit ${application.application_reference}`} title="Edit application status" onClick={() => openDetails(application)}><AdminIcon name="edit" size={16} /></button>
        <button type="button" aria-label={`Delete ${application.application_reference}`} title="Delete application" disabled={deletingId === application.id} onClick={() => void deleteApplication(application)}><AdminIcon name="trash" size={16} /></button>
      </div>,
    ];
  });

  return (
    <main className={styles.page} aria-labelledby="applications-title">
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>Restricted administrator view</span>
          <h1 id="applications-title">Professional Applications</h1>
          <p>Review the latest 250 applications and securely access applicant files. Applications are not published as professional profiles.</p>
        </div>
        <span className={styles.count}>{applications.length} shown</span>
      </header>
      <div className={`admin-stat-grid ${styles.stats}`}>
        <StatCard label="Applications loaded" value={String(applications.length)} change="Latest 250 records" icon="people" onClick={() => { setStatusFilter("All statuses"); setPage(1); }} />
        {statuses.map((status) => (
          <StatCard
            key={status}
            label={statusLabels[status]}
            value={String(applications.filter((application) => application.status === status).length)}
            change="Application status"
            icon={status === "accepted" ? "check" : status === "rejected" ? "close" : "drafts"}
            onClick={() => { setStatusFilter(status); setPage(1); }}
          />
        ))}
      </div>
      {notice ? <div className="admin-insight-feedback" role="status" aria-live="polite"><span>{notice}</span><button type="button" onClick={() => setNotice("")}>Dismiss</button></div> : null}
      <section className="admin-panel admin-list-panel">
        <div className={`admin-toolbar ${styles.toolbar}`}>
          <SearchInput value={query} onChange={(value) => { setQuery(value); setPage(1); }} placeholder="Search by applicant or application reference..." />
          <FilterDropdown
            label="Filter by application status"
            value={statusFilter}
            options={["All statuses", ...statuses.map((status) => statusLabels[status])]}
            onChange={(value) => {
              const status = statuses.find((item) => statusLabels[item] === value);
              setStatusFilter(status || "All statuses");
              setPage(1);
            }}
          />
          <label className="admin-date-filter">
            <span className="admin-visually-hidden">Filter by submission date</span>
            <input aria-label="Filter by submission date" type="date" value={dateFilter} onChange={(event) => { setDateFilter(event.target.value); setPage(1); }} />
          </label>
          {query || statusFilter !== "All statuses" || dateFilter
            ? <button type="button" className="admin-filter-reset" onClick={() => { setQuery(""); setStatusFilter("All statuses"); setDateFilter(""); setPage(1); }}>Clear Filters</button>
            : null}
        </div>
        {applications.length ? (
          <DataTable columns={["Reference / Submitted", "Applicant", "Professional pathway", "Status", "Actions"]} rows={rows} emptyMessage="No applications match these filters." />
        ) : (
          <EmptyState title="No applications yet" description="Professional network applications will appear here after submission." />
        )}
        <div className="admin-table-footer">
          <span>Showing {filtered.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filtered.length)} of {filtered.length} applications</span>
          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </div>
      </section>
      {selected ? (
        <AccessibleDialog
          title={selected.application_reference}
          labelledBy="professional-application-detail-title"
          onClose={closeDetails}
        >
              <dl className={styles.detailList}>
                <div><dt>Applicant</dt><dd>{selected.applicant_name}</dd></div>
                <div><dt>Email</dt><dd><a href={`mailto:${selected.applicant_email}`}>{selected.applicant_email}</a></dd></div>
                <div><dt>Category / hierarchy</dt><dd>{selected.category_code} / {selected.hierarchy_code}</dd></div>
                <div><dt>Position</dt><dd>{selected.position_code}</dd></div>
                <div><dt>Experience</dt><dd>{selected.experience_code}</dd></div>
                <div><dt>Preferred location</dt><dd>{selected.preferred_location}</dd></div>
                <div><dt>Submitted</dt><dd>{displayDate(selected.created_at)}</dd></div>
              </dl>
              <section className={styles.reviewFiles} aria-label="Application files">
                <h3>Private application files</h3>
                {filesLoading ? <p role="status">Preparing secure file links…</p> : null}
                {filesError ? <p className={styles.error} role="alert">{filesError}</p> : null}
                {fileLinks?.cvUrl ? <a href={fileLinks.cvUrl} target="_blank" rel="noopener noreferrer"><AdminIcon name="download" size={16} /> {selected.cv_filename}</a> : null}
                {fileLinks?.profilePhotoUrl ? <a href={fileLinks.profilePhotoUrl} target="_blank" rel="noopener noreferrer"><AdminIcon name="image" size={16} /> {selected.profile_photo_filename || "Profile photo"}</a> : null}
              </section>
              <details className={styles.fullDetails}>
                <summary>Full application details</summary>
                <pre>{JSON.stringify(selected.application_data, null, 2)}</pre>
              </details>
              <div className={styles.statusEditor}>
                <label className="admin-field">
                  <span>Application status</span>
                  <select value={draftStatus} disabled={savingStatus} onChange={(event) => {
                    const status = statuses.find((item) => item === event.target.value);
                    if (status) setDraftStatus(status);
                  }}>
                    {statuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
                  </select>
                </label>
                <button className="admin-button" type="button" disabled={savingStatus || draftStatus === selected.status} onClick={() => void saveStatus()}>
                  {savingStatus ? "Saving…" : "Save status"}
                </button>
              </div>
              {detailNotice ? <p className={styles.inlineNotice} role="status">{detailNotice}</p> : null}
        </AccessibleDialog>
      ) : null}
      {emailApplication ? (
        <AdminEmailDialog
          title="Email professional applicant"
          labelledBy="professional-application-email-title"
          recipientName={emailApplication.applicant_name}
          recipientEmail={emailApplication.applicant_email}
          initialSubject={`Regarding your professional application ${emailApplication.application_reference}`}
          initialMessage={`Hello ${emailApplication.applicant_name},\n\nI am contacting you regarding your professional application ${emailApplication.application_reference}.\n\nRegards,\nAstronis Global`}
          onClose={() => setEmailApplication(null)}
          onSend={(subject, message, _recipientEmail, attachments) => sendApplicationEmail(emailApplication.id, subject, message, attachments)}
        />
      ) : null}
    </main>
  );
}

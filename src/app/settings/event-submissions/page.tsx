"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ImageOff, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useEventSubmissionReview } from "@/hooks/useEventSubmissions";
import { SubmissionStatusPill } from "@/components/events/EventSubmissionCard";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmModal } from "@/components/ui/Modal";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { TabIndicator } from "@/components/ui/TabIndicator";
import { formatAfterLongDay, formatAfterTime, timeAgo } from "@/lib/afters";
import { apiErrorMessage } from "@/lib/apiErrors";
import { eventPath } from "@/lib/eventPath";
import { openFileUrl } from "@/lib/externalBrowser";
import { REJECT_REASON_MAX, canReviewEventSubmissions, contactHref, isValidRejectReason, submissionIsPast } from "@/lib/eventSubmissionsAdmin";
import { cn, isValidImageUrl } from "@/lib/utils";
import { SUBMITTER_ROLE_LABELS, type AdminEventSubmission, type EventSubmissionStatus } from "@/types/eventSubmissions";

const TABS: { id: EventSubmissionStatus; label: string; empty: string }[] = [
  { id: "pending", label: "En revisión", empty: "No hay eventos para revisar." },
  { id: "published", label: "Publicados", empty: "Todavía no se publicó ninguno." },
  { id: "rejected", label: "Rechazados", empty: "No hay eventos rechazados." },
];

/**
 * /settings/event-submissions: los eventos que manda la gente desde "Publicar evento", para publicarlos o rechazarlos.
 * Solo ADMIN (el backend también lo exige). El mail que recibe el equipo por cada envío abre esta pantalla.
 */
export default function EventSubmissionsReviewPage() {
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const allowed = canReviewEventSubmissions(user);

  useEffect(() => {
    if (isLoading || allowed) return;
    router.replace(user ? "/settings" : "/login");
  }, [isLoading, allowed, user, router]);

  return allowed ? <Review /> : null;
}

function Review() {
  const goBack = useBackNavigation("/settings");
  const [tab, setTab] = useState<EventSubmissionStatus>("pending");
  const review = useEventSubmissionReview(tab);
  const [publishing, setPublishing] = useState<AdminEventSubmission | null>(null);
  const [rejecting, setRejecting] = useState<AdminEventSubmission | null>(null);

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <ScreenHeader title="Eventos enviados" onBack={goBack}>
        <div className="relative flex" role="tablist" aria-label="Eventos enviados">
          <TabIndicator variant="underline" inset={16} />
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn("relative z-[1] flex-1 h-11 text-sm font-semibold transition-colors", tab === t.id ? "text-ink" : "text-ink-3")}
            >
              {t.label}
            </button>
          ))}
        </div>
      </ScreenHeader>

      <div className="relative w-full max-w-2xl mx-auto px-4 py-5 flex flex-col gap-4">
        {review.status === "loading" ? (
          <p className="m-0 text-sm text-ink-2 flex items-center gap-2">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Cargando…
          </p>
        ) : review.status === "error" ? (
          <div className="flex flex-col gap-3 items-start">
            <p className="m-0 text-sm text-danger" role="alert">No pudimos cargar los eventos enviados.</p>
            <Button variant="secondary" onClick={() => void review.reload()}>Reintentar</Button>
          </div>
        ) : review.submissions.length === 0 ? (
          <p className="m-0 py-12 text-center text-[15px] text-ink-2">{TABS.find((t) => t.id === tab)?.empty}</p>
        ) : (
          review.submissions.map((submission) => (
            <SubmissionReviewCard
              key={submission.id}
              submission={submission}
              onPublish={() => {
                review.clearErrors();
                setPublishing(submission);
              }}
              onReject={() => {
                review.clearErrors();
                setRejecting(submission);
              }}
            />
          ))
        )}
      </div>

      <ConfirmModal
        isOpen={publishing !== null}
        onClose={() => setPublishing(null)}
        title="¿Publicar este evento?"
        message={publishing ? `${publishing.name} va a aparecer en Eventos y le avisamos a @${publishing.submitter.username}.` : ""}
        confirmText="Publicar"
        isLoading={review.isPublishing}
        onConfirm={() => {
          if (publishing) void review.publish(publishing.id).then(() => setPublishing(null), () => undefined);
        }}
      >
        {review.publishError && (
          <p className="m-0 mt-3 text-sm text-danger" role="alert">{apiErrorMessage(review.publishError, "No se pudo publicar. Probá de nuevo.")}</p>
        )}
      </ConfirmModal>

      <RejectSheet
        key={rejecting?.id ?? "closed"}
        submission={rejecting}
        isSaving={review.isRejecting}
        error={review.rejectError}
        onClose={() => setRejecting(null)}
        onReject={(id, reason) => void review.reject({ id, reason }).then(() => setRejecting(null), () => undefined)}
      />
    </main>
  );
}

function SubmissionReviewCard({ submission, onPublish, onReject }: { submission: AdminEventSubmission; onPublish: () => void; onReject: () => void }) {
  const flyer = isValidImageUrl(submission.flyerUrl) ? submission.flyerUrl.trim() : null;
  const pending = submission.status === "pending";
  const contact = contactHref(submission.contact);

  return (
    <article className="rounded-card bg-surface border border-line p-4 flex flex-col gap-4 text-sm">
      <header className="flex gap-3.5">
        <button
          type="button"
          disabled={!flyer}
          onClick={() => flyer && openFileUrl(flyer)}
          aria-label={`Ver el flyer de ${submission.name}`}
          className="w-[84px] h-[112px] shrink-0 rounded-[12px] bg-surface-2 bg-cover bg-center flex items-center justify-center focus-visible:outline-2 focus-visible:outline-accent"
          style={flyer ? { backgroundImage: `url(${JSON.stringify(flyer)})` } : undefined}
        >
          {!flyer && <ImageOff className="size-5 text-ink-3" aria-hidden="true" />}
        </button>
        <div className="min-w-0 flex-1 flex flex-col gap-1">
          <h2 className="m-0 text-[16px] font-bold leading-tight break-words">{submission.name}</h2>
          <p className="m-0 text-ink-2">{formatAfterLongDay(submission.startsAt)} · {formatAfterTime(submission.startsAt)}</p>
          <p className="m-0 text-ink-2 break-words">{submission.venueName}, {submission.venueAddress}</p>
          <p className="m-0 text-xs text-ink-3">Enviado {timeAgo(submission.createdAt)}</p>
          {!pending && <div className="pt-1"><SubmissionStatusPill status={submission.status} /></div>}
        </div>
      </header>

      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
        <Detail label="Lo mandó">
          <Link href={`/profile/${encodeURIComponent(submission.submitter.username)}`} className="font-semibold text-ink underline-offset-2 hover:underline">@{submission.submitter.username}</Link>
          {" · "}{SUBMITTER_ROLE_LABELS[submission.submitterRole] ?? submission.submitterRole}
        </Detail>
        <Detail label="Contacto">
          {contact ? <a href={contact} className="text-ink underline underline-offset-2">{submission.contact}</a> : submission.contact}
        </Detail>
        {submission.country && <Detail label="País">{submission.country === "AR" ? "Argentina" : "Uruguay"}</Detail>}
        {submission.genres.length > 0 && <Detail label="Géneros">{submission.genres.join(", ")}</Detail>}
        {submission.lineup && <Detail label="Line-up"><span className="whitespace-pre-line">{submission.lineup}</span></Detail>}
        <Detail label="Entradas">
          {submission.ticketUrl ? (
            <button type="button" onClick={() => submission.ticketUrl && openFileUrl(submission.ticketUrl)} className="text-left text-ink underline underline-offset-2 break-all">{submission.ticketUrl}</button>
          ) : "Sin link"}
        </Detail>
        {submission.rejectReason && <Detail label="Motivo">{submission.rejectReason}</Detail>}
      </dl>

      {pending && submissionIsPast(submission.startsAt) && (
        <p className="m-0 text-xs text-ink-2 flex items-center gap-1.5">
          <AlertTriangle className="size-3.5 shrink-0 text-danger" aria-hidden="true" /> La fecha ya pasó.
        </p>
      )}
      {pending && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onReject}>Rechazar</Button>
          <Button onClick={onPublish}>Publicar</Button>
        </div>
      )}
      {submission.status === "published" && submission.eventId && (
        <Link href={eventPath({ id: submission.eventId })} className="font-semibold text-accent hover:text-accent-hover">Ver evento</Link>
      )}
    </article>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-ink-3">{label}</dt>
      <dd className="m-0 min-w-0 text-ink-2 break-words select-text">{children}</dd>
    </>
  );
}

const REJECT_FORM = "reject-event-submission";

function RejectSheet({ submission, isSaving, error, onClose, onReject }: {
  submission: AdminEventSubmission | null;
  isSaving: boolean;
  error: unknown;
  onClose: () => void;
  onReject: (id: string, reason: string) => void;
}) {
  const [reason, setReason] = useState("");

  return (
    <GlassSheet
      open={submission !== null}
      onClose={onClose}
      title="Rechazar evento"
      subtitle={submission?.name}
      footer={
        <Button type="submit" form={REJECT_FORM} size="full" disabled={isSaving || !isValidRejectReason(reason)}>
          {isSaving ? "Rechazando…" : "Rechazar evento"}
        </Button>
      }
    >
      <form
        id={REJECT_FORM}
        className="px-4 pt-1 pb-4 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (submission && !isSaving && isValidRejectReason(reason)) onReject(submission.id, reason.trim());
        }}
      >
        <label htmlFor="reject-reason" className="text-[13px] font-bold text-ink">Motivo</label>
        <textarea
          id="reject-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={REJECT_REASON_MAX}
          rows={4}
          placeholder="Por ejemplo: falta la dirección del lugar."
          aria-describedby="reject-reason-hint"
          className="w-full rounded-control bg-bg/60 border border-line-strong px-3.5 py-3 text-base text-ink placeholder:text-ink-3 outline-none focus:border-accent resize-none"
        />
        <p id="reject-reason-hint" className="m-0 text-xs text-ink-2">Lo ve quien mandó el evento.</p>
        {error != null && (
          <p className="m-0 text-sm text-danger" role="alert">{apiErrorMessage(error, "No se pudo rechazar. Probá de nuevo.")}</p>
        )}
      </form>
    </GlassSheet>
  );
}

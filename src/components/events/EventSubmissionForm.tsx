"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, ImagePlus } from "lucide-react";
import { ScreenHeader } from "@/components/ui/ScreenHeader";
import { SubmissionField, SubmissionIcon, SubmissionInput, SubmissionPicker, SubmissionSection } from "@/components/events/SubmissionFields";
import { EventSubmissionCard } from "@/components/events/EventSubmissionCard";
import { formatTempCrewEventDate } from "@/components/match/TempCrewCards";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useEventCountry } from "@/hooks/useEventCountry";
import { useMySubmissions, useSimilarEvents, useSubmitEvent } from "@/hooks/useEventSubmissions";
import { apiErrorMessage } from "@/lib/apiErrors";
import { EVENT_COUNTRIES, type EventCountry } from "@/lib/eventCountry";
import { submissionDateLabel, submissionTicketUrl } from "@/lib/eventSubmissionForm";
import { isValidImageUrl } from "@/lib/utils";
import { EVENT_SUBMISSION_GENRES, SUBMITTER_ROLE_LABELS, type EventSubmitterRole } from "@/types/eventSubmissions";
import { eventPath } from "@/lib/eventPath";

const ROLES = Object.keys(SUBMITTER_ROLE_LABELS) as EventSubmitterRole[];

/**
 * "Publicar evento" (rediseño-organizadores/PROMPT.md de Emil): pasa por revisión antes de publicarse. Una tarjeta por
 * tema y "Enviar evento" fijo abajo, apagado hasta completar lo obligatorio. En escritorio, columna lateral.
 */
export function EventSubmissionForm() {
  const ids = useId();
  const router = useRouter();
  const goBack = useBackNavigation("/events");
  const submit = useSubmitEvent();
  const { submissions, status: submissionsStatus } = useMySubmissions();
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  // Arranca en el país que se está viendo; se puede mandar una fiesta del otro.
  const { country: currentCountry } = useEventCountry();
  const [chosenCountry, setChosenCountry] = useState<EventCountry | null>(null);
  const country = chosenCountry ?? currentCountry;
  const [venueName, setVenueName] = useState("");
  const [venueAddress, setVenueAddress] = useState("");
  const [flyer, setFlyer] = useState<File | null>(null);
  const [flyerError, setFlyerError] = useState<string | null>(null);
  const [ticketUrl, setTicketUrl] = useState("");
  const [ticketUrlLeft, setTicketUrlLeft] = useState(false);
  const [lineup, setLineup] = useState("");
  const [genres, setGenres] = useState<string[]>([]);
  const [role, setRole] = useState<EventSubmitterRole>("organizer");
  const [contact, setContact] = useState("");
  const [rights, setRights] = useState(false);
  const [dismissedSimilar, setDismissedSimilar] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);

  const ticketLink = submissionTicketUrl(ticketUrl);
  const similar = useSimilarEvents(name, date || undefined);
  const showSimilar = similar.length > 0 && dismissedSimilar !== name.trim().toLowerCase();

  const flyerPreview = useMemo(() => (flyer ? URL.createObjectURL(flyer) : null), [flyer]);
  useEffect(() => () => {
    if (flyerPreview) URL.revokeObjectURL(flyerPreview);
  }, [flyerPreview]);

  const problems = useMemo(() => {
    const list: Record<string, string> = {};
    if (!name.trim()) list.name = "Falta el nombre.";
    if (!date || !time) list.when = "Falta la fecha y la hora.";
    if (!country) list.country = "Elegí en qué país es.";
    if (!venueName.trim()) list.venueName = "Falta el lugar.";
    if (!venueAddress.trim()) list.venueAddress = "Falta la dirección del lugar.";
    if (!flyer) list.flyer = "Sin flyer no lo podemos publicar.";
    if (ticketLink && !/^https?:\/\/\S+\.\S+/i.test(ticketLink)) list.ticketUrl = "Pegá el link completo (https://…).";
    if (genres.length === 0) list.genres = "Elegí al menos un género.";
    if (!contact.trim()) list.contact = "Dejanos cómo contactarte.";
    if (!rights) list.rights = "Confirmá que tenés permiso para compartirlo.";
    return list;
  }, [name, date, time, country, venueName, venueAddress, flyer, ticketLink, genres, contact, rights]);
  const isValid = Object.keys(problems).length === 0;
  const errorOf = (key: string) => (showErrors && problems[key]) || null;

  const pickFlyer = (file: File | undefined) => {
    setFlyerError(null);
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) {
      setFlyerError("Usá una imagen JPG, PNG o WebP.");
      return;
    }
    setFlyer(file);
  };

  const send = async () => {
    if (submit.isLoading) return;
    if (!isValid || !flyer || !country) {
      setShowErrors(true);
      // Lleva al primer campo que falta (los marca recién este render).
      requestAnimationFrame(() => formRef.current?.querySelector("[data-invalid]")?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return;
    }
    try {
      await submit.mutate({
        flyer,
        input: {
          name: name.trim(),
          // Hora local con el offset explícito: Uruguay y Argentina comparten -03:00.
          startsAt: `${date}T${time}:00-03:00`,
          venueName: venueName.trim(),
          venueAddress: venueAddress.trim(),
          country,
          ticketUrl: ticketLink || undefined,
          lineup: lineup.trim() || undefined,
          genres,
          submitterRole: role,
          contact: contact.trim(),
          rightsConfirmed: true,
        },
      });
      router.push("/events/submissions?sent=1");
    } catch {
      // el error se muestra abajo (y kyc_required abre la hoja de verificación)
    }
  };

  const submitLabel = submit.isLoading ? "Enviando…" : "Enviar evento";
  const submitError = submit.error ? apiErrorMessage(submit.error, "No pudimos mandar el evento. Probá de nuevo.") : null;

  const form = (
    <div ref={formRef}>
      <Link
        href="/events/submissions"
        className="flex h-10 items-center gap-[9px] rounded-full bg-accent/[0.08] px-3.5 text-[13.5px] text-ink shadow-[inset_0_0_0_0.5px_rgba(212,255,0,0.28)] focus-visible:outline-2 focus-visible:outline-accent"
      >
        <SubmissionIcon name="clock" className="size-4 shrink-0 text-accent" />
        <span className="truncate">
          <b>Lo revisamos en 24–48 h</b> <span className="text-[rgba(245,245,247,0.5)]">· Mis envíos</span>
        </span>
      </Link>

      <SubmissionSection title="Flyer">
        <div data-invalid={errorOf("flyer") ? "" : undefined}>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Flyer del evento" className="sr-only" tabIndex={-1} onChange={(e) => pickFlyer(e.target.files?.[0])} />
          {flyerPreview ? (
            <div className="flex items-center gap-4">
              <span
                aria-hidden="true"
                className="h-[105px] w-[84px] shrink-0 rounded-[12px] bg-surface-2 bg-cover bg-center shadow-[0_0_0_0.5px_rgba(255,255,255,0.18),0_8px_18px_rgba(0,0,0,0.4)]"
                style={{ backgroundImage: `url(${JSON.stringify(flyerPreview)})` }}
              />
              <div className="min-w-0 flex-1">
                <p className="m-0 text-[15px] font-semibold leading-tight">Flyer cargado</p>
                <p className="m-0 mt-1 text-[13px] leading-snug text-[rgba(245,245,247,0.5)]">Vertical 4:5 · se ve así en Root</p>
                <div className="glass glass--clear mt-2.5 inline-flex h-9 rounded-full">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="relative flex h-full cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13.5px] font-semibold text-[#F5F5F7] before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <SubmissionIcon name="image" className="size-[15px]" />
                    Cambiar
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex h-[120px] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[16px] border border-dashed border-white/20 bg-white/[0.03] text-[15px] font-semibold text-ink transition-colors hover:bg-white/[0.06] focus-visible:outline-2 focus-visible:outline-accent"
            >
              <ImagePlus className="mb-1.5 size-[22px] text-[rgba(245,245,247,0.5)]" strokeWidth={1.8} aria-hidden="true" />
              Subí el flyer
              <span className="text-[13px] font-normal text-[rgba(245,245,247,0.5)]">Vertical 4:5</span>
            </button>
          )}
          {(flyerError || errorOf("flyer")) && <span role="alert" className="block px-1 pt-[7px] text-[12.5px] text-danger">{flyerError ?? errorOf("flyer")}</span>}
        </div>
      </SubmissionSection>

      <SubmissionSection title="Evento">
        <SubmissionField htmlFor={`${ids}-name`} label="Nombre del evento" error={errorOf("name")}>
          <SubmissionInput id={`${ids}-name`} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Ej: Warehouse Sessions #4" />
          {showSimilar && (
            <div className="mt-2.5 flex flex-col gap-2.5 rounded-[16px] bg-white/[0.04] p-3 shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.12)]" aria-live="polite">
              <span className="text-[13px] font-semibold text-ink-2">¿Es este? Ya está en root</span>
              {similar.map((event) => (
                <Link key={event.id} href={eventPath(event)} className="flex items-center gap-3 rounded-[12px] bg-white/[0.04] p-2.5 transition-colors hover:bg-white/[0.08]">
                  <span
                    aria-hidden="true"
                    className="h-[55px] w-11 shrink-0 rounded-lg bg-surface-2 bg-cover bg-center"
                    style={isValidImageUrl(event.cinematicBannerUrl) ? { backgroundImage: `url(${JSON.stringify(event.cinematicBannerUrl.trim())})` } : undefined}
                  />
                  <span className="flex min-w-0 flex-1 flex-col gap-[3px]">
                    <span className="truncate text-sm font-semibold">{event.title}</span>
                    <span className="truncate text-xs text-ink-2">{[formatTempCrewEventDate(event.date, true), event.location].filter(Boolean).join(" · ")}</span>
                  </span>
                  <ChevronRight className="size-[18px] shrink-0 text-ink-3" aria-hidden="true" />
                </Link>
              ))}
              <button type="button" onClick={() => setDismissedSimilar(name.trim().toLowerCase())} className="submit-chip self-start">
                No, es otro
              </button>
            </div>
          )}
        </SubmissionField>
        <div data-invalid={errorOf("when") ? "" : undefined}>
          <div className="flex gap-2.5">
            <SubmissionField htmlFor={`${ids}-date`} label="Fecha" className="flex-1">
              <SubmissionPicker id={`${ids}-date`} type="date" value={date} display={submissionDateLabel(date)} placeholder="Elegí día" onChange={setDate} />
            </SubmissionField>
            <SubmissionField htmlFor={`${ids}-time`} label="Hora" className="flex-1">
              <SubmissionPicker id={`${ids}-time`} type="time" value={time} display={time} placeholder="Elegí hora" onChange={setTime} />
            </SubmissionField>
          </div>
          {errorOf("when") && <span role="alert" className="block px-1 pt-[7px] text-[12.5px] text-danger">{errorOf("when")}</span>}
        </div>
      </SubmissionSection>

      <SubmissionSection title="Lugar">
        <SubmissionField labelId={`${ids}-country`} label="País" error={errorOf("country")}>
          <div role="group" aria-labelledby={`${ids}-country`} className="flex flex-wrap gap-2">
            {EVENT_COUNTRIES.map(({ code, name: countryName, flag }) => (
              <button key={code} type="button" aria-pressed={country === code} onClick={() => setChosenCountry(code)} className="submit-chip">
                <span aria-hidden="true">{flag}</span>
                {countryName}
              </button>
            ))}
          </div>
        </SubmissionField>
        <SubmissionField htmlFor={`${ids}-venue`} label="Lugar" error={errorOf("venueName")}>
          <SubmissionInput icon="pin" id={`${ids}-venue`} value={venueName} maxLength={120} onChange={(e) => setVenueName(e.target.value)} placeholder="Nombre del lugar" />
        </SubmissionField>
        <SubmissionField htmlFor={`${ids}-address`} label="Dirección" error={errorOf("venueAddress")}>
          <SubmissionInput id={`${ids}-address`} value={venueAddress} maxLength={200} onChange={(e) => setVenueAddress(e.target.value)} placeholder="Calle y número" />
        </SubmissionField>
      </SubmissionSection>

      <SubmissionSection title="Entradas">
        <SubmissionField labelId={`${ids}-role`} label="¿Quién sos?">
          <div role="group" aria-labelledby={`${ids}-role`} className="flex flex-wrap gap-2">
            {ROLES.map((value) => (
              <button key={value} type="button" aria-pressed={role === value} onClick={() => setRole(value)} className="submit-chip">
                {SUBMITTER_ROLE_LABELS[value]}
              </button>
            ))}
          </div>
        </SubmissionField>
        <SubmissionField
          htmlFor={`${ids}-link`}
          label={role === "rrpp" ? "Tu link de venta" : "Link de entradas"}
          hintId={`${ids}-link-h`}
          hint={<><span className="text-accent">Acá mandamos a la gente a comprar.</span> Revisá que funcione.</>}
          // Con el botón apagado, un link mal escrito se tiene que ver apenas se sale del campo.
          error={showErrors || ticketUrlLeft ? problems.ticketUrl : null}
        >
          <SubmissionInput
            icon="link"
            highlighted
            id={`${ids}-link`}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            aria-describedby={`${ids}-link-h`}
            value={ticketUrl}
            onChange={(e) => {
              setTicketUrl(e.target.value);
              setTicketUrlLeft(false);
            }}
            onBlur={() => setTicketUrlLeft(true)}
            placeholder="Pegá el link de venta"
          />
        </SubmissionField>
      </SubmissionSection>

      <SubmissionSection title="Line-up">
        <SubmissionField htmlFor={`${ids}-lineup`} label="Line-up">
          <SubmissionInput id={`${ids}-lineup`} value={lineup} maxLength={200} onChange={(e) => setLineup(e.target.value)} placeholder="Ej: Bruno Silva, Nico Varela" />
        </SubmissionField>
        <SubmissionField labelId={`${ids}-genres`} label="Géneros" error={errorOf("genres")}>
          <div role="group" aria-labelledby={`${ids}-genres`} className="flex flex-wrap gap-2">
            {EVENT_SUBMISSION_GENRES.map((genre) => {
              const on = genres.includes(genre);
              return (
                <button key={genre} type="button" aria-pressed={on} onClick={() => setGenres((g) => (on ? g.filter((x) => x !== genre) : [...g, genre]))} className="submit-chip">
                  {genre}
                </button>
              );
            })}
          </div>
        </SubmissionField>
      </SubmissionSection>

      <SubmissionSection title="Contacto">
        <SubmissionField htmlFor={`${ids}-contact`} label="¿Cómo te contactamos?" hintId={`${ids}-contact-h`} hint="Solo si necesitamos preguntarte algo." error={errorOf("contact")}>
          <SubmissionInput id={`${ids}-contact`} value={contact} maxLength={120} onChange={(e) => setContact(e.target.value)} aria-describedby={`${ids}-contact-h`} placeholder="Mail, WhatsApp o Instagram" />
        </SubmissionField>
      </SubmissionSection>

      <div className="mt-[18px] px-1" data-invalid={errorOf("rights") ? "" : undefined}>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[13.5px] leading-[1.4] text-[rgba(245,245,247,0.75)]">
          <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} className="peer sr-only" />
          <span
            aria-hidden="true"
            className="flex size-6 shrink-0 items-center justify-center rounded-[8px] bg-white/[0.06] text-transparent shadow-[inset_0_0_0_1px_rgba(255,255,255,0.22)] transition-colors peer-checked:bg-accent peer-checked:text-[#0A0A0D] peer-checked:shadow-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="size-[15px]">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
          </span>
          Tengo permiso para compartir el flyer y los datos del evento.
        </label>
        {errorOf("rights") && <span role="alert" className="block pt-1 text-[12.5px] text-danger">{errorOf("rights")}</span>}
      </div>
    </div>
  );

  return (
    <div className="relative min-h-[100dvh] bg-bg pb-[calc(9.5rem+var(--root-safe-bottom))] text-ink lg:pb-16">
      <ScreenHeader title="Publicar evento" onBack={goBack} className="lg:max-w-none lg:px-0" />

      <div className="relative mx-auto flex w-full max-w-2xl flex-col px-5 pt-1 md:px-4 lg:max-w-none lg:flex-row lg:items-start lg:gap-10 lg:px-0">
        <div className="min-w-0 lg:max-w-[760px] lg:flex-1">
          {form}
          {/* Fijo abajo en el celular; en escritorio, al final del formulario. */}
          <div className="fixed inset-x-0 bottom-0 z-30 bg-[linear-gradient(180deg,rgba(10,11,13,0),#0A0B0D_24%)] px-5 pb-[calc(1.25rem+var(--root-safe-bottom))] pt-[26px] lg:static lg:bg-none lg:px-0 lg:pb-0">
            <div className="mx-auto flex max-w-2xl flex-col gap-2.5 lg:max-w-none">
              {submitError && <p role="alert" className="m-0 text-center text-[13px] text-danger">{submitError}</p>}
              {/* Apagado con aria-disabled y no `disabled`: tocarlo marca lo que falta. */}
              <button type="button" onClick={() => void send()} aria-disabled={!isValid || submit.isLoading} aria-describedby={isValid ? undefined : `${ids}-missing`} className="submit-send">
                <SubmissionIcon name="send" className="size-[18px]" />
                {submitLabel}
              </button>
              {!isValid && (
                <p id={`${ids}-missing`} className="m-0 text-center text-[12.5px] leading-[1.3] text-[rgba(245,245,247,0.5)]">Completá lo obligatorio para enviar</p>
              )}
            </div>
          </div>
        </div>
        <aside className="hidden lg:flex flex-col gap-6 w-[360px] shrink-0 pt-2">
          <section aria-labelledby={`${ids}-how`} className="settings-card !rounded-[22px] p-[18px] flex flex-col gap-3.5">
            <h2 id={`${ids}-how`} className="label-mono text-ink-2 m-0">Cómo funciona</h2>
            <ol className="m-0 p-0 list-none flex flex-col gap-3.5">
              {[
                ["Nos mandás el evento", "Con flyer, fecha y link de entradas."],
                ["Lo revisamos", "En 24 a 48 h. Si falta algo, te escribimos."],
                ["Sale en root", "Aparece en Eventos y te avisamos."],
              ].map(([titleText, hint], index) => (
                <li key={titleText} className="flex gap-3 items-start">
                  <span className="size-7 shrink-0 rounded-full bg-accent text-on-accent num-mono text-sm font-semibold flex items-center justify-center">{index + 1}</span>
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold">{titleText}</span>
                    <span className="text-[13px] text-ink-2">{hint}</span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <section aria-labelledby={`${ids}-mine`} className="flex flex-col gap-3">
            <div className="flex justify-between items-baseline">
              <h2 id={`${ids}-mine`} className="font-display text-[22px] m-0">Mis envíos</h2>
              {submissionsStatus === "ready" && <span className="num-mono text-sm text-ink-2">{submissions.length}</span>}
            </div>
            {submissionsStatus === "ready" && submissions.length === 0 && <p className="m-0 text-sm text-ink-2">Todavía no mandaste ningún evento.</p>}
            {submissions.length > 0 && (
              <ul className="m-0 p-0 list-none flex flex-col gap-2.5">
                {submissions.slice(0, 4).map((submission) => <EventSubmissionCard key={submission.id} submission={submission} />)}
              </ul>
            )}
            {submissions.length > 4 && <Link href="/events/submissions" className="text-sm font-semibold text-accent">Ver todos</Link>}
          </section>
        </aside>
      </div>
    </div>
  );
}

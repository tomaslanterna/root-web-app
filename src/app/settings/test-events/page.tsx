"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, ChevronLeft, FlaskConical, Loader2, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { useTestEvents, type TestEventItem } from "@/hooks/useTestEvents";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { LoginRequired } from "@/components/ui/LoginRequired";
import { ConfirmModal } from "@/components/ui/Modal";
import { TestEventForm } from "@/components/events/TestEventForm";
import { eventPath } from "@/lib/eventPath";
import { TEST_EVENT_RADIUS_DEFAULT, TEST_EVENT_STATUS_LABEL, type TestEventStatus } from "@/lib/testEvents";
import { cn } from "@/lib/utils";
import type { CreateTestEventInput } from "@/types/events";

const timeZone = "America/Montevideo";
const dayFormat = new Intl.DateTimeFormat("es-AR", { weekday: "short", day: "numeric", month: "short", timeZone });
const hourFormat = new Intl.DateTimeFormat("es-AR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone });

/** "Lun 14 dic · 21:00 – 00:00" (las horas de los eventos son de Montevideo, como en el detalle). */
function formatWhen(start: Date, end: Date | null): string {
  if (Number.isNaN(start.getTime())) return "Fecha a confirmar";
  const day = dayFormat.format(start).replace(/\./g, "").replace(/^\w/, (c) => c.toUpperCase());
  return `${day} · ${hourFormat.format(start)}${end ? ` – ${hourFormat.format(end)}` : ""}`;
}

const STATUS_CLASS: Record<TestEventStatus, string> = {
  live: "bg-accent text-on-accent",
  upcoming: "bg-accent/12 text-accent",
  ended: "bg-surface-2 text-ink-3",
};

/** /settings/test-events: crear y borrar eventos de prueba ocultos (solo testers). */
export default function TestEventsPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const goBack = useBackNavigation("/settings");
  const testEvents = useTestEvents();
  const [confirming, setConfirming] = useState<TestEventItem | null>(null);

  if (!authLoading && !user) return <LoginRequired />;

  const createAndOpen = async (input: CreateTestEventInput) => {
    const event = await testEvents.create(input);
    router.push(eventPath(event));
  };

  const confirmDelete = async () => {
    if (!confirming) return;
    try {
      await testEvents.deleteEvent(confirming.event.id);
    } catch {
      // El error queda en testEvents.deleteError.
    } finally {
      setConfirming(null);
    }
  };

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <header className="sticky top-0 z-30 w-full bg-bg/95 backdrop-blur-md border-b border-line">
        <div className="w-full max-w-2xl mx-auto px-4 pt-[calc(0.75rem+var(--root-safe-top))] pb-3 md:pt-6 flex items-center gap-3">
          <SwipeBack onBack={goBack} />
          <button
            type="button"
            onClick={goBack}
            aria-label="Volver"
            className="size-11 shrink-0 rounded-control bg-surface border border-line flex items-center justify-center hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ChevronLeft className="size-[22px]" aria-hidden="true" />
          </button>
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">Eventos de prueba</h1>
        </div>
      </header>

      {testEvents.access === "forbidden" ? (
        <section className="w-full max-w-2xl mx-auto px-4 py-20 flex flex-col items-center gap-4 text-center">
          <div className="size-16 rounded-full bg-surface border border-line flex items-center justify-center">
            <FlaskConical className="size-7 text-ink-3" aria-hidden="true" />
          </div>
          <p className="m-0 text-[15px] font-semibold">No tenés acceso a eventos de prueba</p>
          <button
            type="button"
            onClick={goBack}
            className="h-11 px-5 rounded-full bg-surface-2 border border-line-strong text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
          >
            Volver
          </button>
        </section>
      ) : testEvents.access !== "allowed" && testEvents.loadFailed ? (
        // Todavía no se sabe si es tester (falló la red): se ofrece reintentar en vez de mostrar el formulario.
        <section className="w-full max-w-2xl mx-auto px-4 py-20 flex flex-col items-center gap-3 text-center">
          <p className="m-0 text-sm text-ink-2">No pudimos cargar los eventos de prueba.</p>
          <button
            type="button"
            onClick={testEvents.retry}
            className="h-10 px-4 rounded-xl bg-surface-2 border border-line-strong text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
          >
            Reintentar
          </button>
        </section>
      ) : testEvents.access !== "allowed" ? (
        <div className="w-full max-w-2xl mx-auto px-4 pt-4 flex flex-col gap-6" aria-busy="true" aria-hidden="true">
          <div className="h-[76px] rounded-card bg-surface border border-line animate-pulse" />
          <div className="h-[520px] rounded-card bg-surface border border-line animate-pulse" />
        </div>
      ) : (
        <div className="w-full max-w-2xl mx-auto px-4 pt-4 flex flex-col gap-6">
          <p className="m-0 flex gap-3 rounded-card border border-accent/20 bg-accent/[0.06] p-4 text-sm text-ink-2 leading-relaxed">
            <FlaskConical className="size-5 shrink-0 text-accent mt-px" aria-hidden="true" />
            <span>
              Solo los ven los testers. Sirven para probar el conteo de pasos: marcás “voy” (ya queda marcado) y entrás
              en la geocerca.
            </span>
          </p>

          <section aria-labelledby="new-test-event" className="rounded-card bg-surface border border-line p-4 md:p-5">
            <h2 id="new-test-event" className="m-0 mb-4 text-[17px] font-bold">Nuevo evento de prueba</h2>
            <TestEventForm
              onSubmit={createAndOpen}
              isSubmitting={testEvents.isCreating}
              submitError={testEvents.createError}
            />
          </section>

          <section aria-labelledby="test-event-list" aria-busy={testEvents.isLoading}>
            <h2 id="test-event-list" className="label-mono m-0 mb-2 text-ink-3">En curso, próximos y recientes</h2>
            {testEvents.deleteError && (
              <p role="alert" className="m-0 mb-2 text-sm text-danger">{testEvents.deleteError}</p>
            )}
            {testEvents.isLoading ? (
              <ul className="m-0 p-0 list-none flex flex-col gap-2" aria-hidden="true">
                {[0, 1].map((i) => (
                  <li key={i} className="h-[88px] rounded-card bg-surface border border-line animate-pulse" />
                ))}
              </ul>
            ) : testEvents.loadFailed ? (
              <div className="py-10 flex flex-col items-center gap-3 text-center">
                <p className="m-0 text-sm text-ink-2">No pudimos cargar los eventos de prueba.</p>
                <button
                  type="button"
                  onClick={testEvents.retry}
                  className="h-10 px-4 rounded-xl bg-surface-2 border border-line-strong text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Reintentar
                </button>
              </div>
            ) : testEvents.items.length === 0 ? (
              <p className="m-0 py-10 text-center text-sm text-ink-2">Todavía no hay eventos de prueba.</p>
            ) : (
              <ul className="m-0 p-0 list-none flex flex-col gap-2">
                {testEvents.items.map((item) => {
                  const { event, status } = item;
                  const deleting = testEvents.deletingId === event.id;
                  return (
                    <li
                      key={event.id}
                      className={cn(
                        "rounded-card bg-surface border p-3.5 flex items-start gap-3 transition-opacity",
                        status === "live" ? "border-accent/40" : "border-line",
                        deleting && "opacity-60",
                      )}
                    >
                      <Link
                        href={eventPath(event)}
                        className="flex-1 min-w-0 flex flex-col gap-1.5 rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span className={cn("label-mono shrink-0 px-2 py-1 rounded-full inline-flex items-center gap-1.5", STATUS_CLASS[status])}>
                            {status === "live" && <span className="size-1.5 rounded-full bg-on-accent animate-pulse" aria-hidden="true" />}
                            {TEST_EVENT_STATUS_LABEL[status]}
                          </span>
                          <span className="truncate text-[15px] font-semibold">{event.title}</span>
                          <ArrowUpRight className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
                        </span>
                        <span className="num-mono text-[13px] text-ink-2">{formatWhen(item.start, item.end)}</span>
                        <span className="text-xs text-ink-3 truncate">
                          Radio {event.geofenceRadiusMeters ?? TEST_EVENT_RADIUS_DEFAULT} m{event.location ? ` · ${event.location}` : ""}
                        </span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirming(item)}
                        disabled={deleting}
                        aria-label={`Borrar ${event.title}`}
                        className="h-9 px-3 shrink-0 rounded-xl bg-surface-2 border border-line-strong text-[13px] font-semibold text-ink-2 inline-flex items-center gap-1.5 hover:text-danger active:scale-[0.97] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-accent"
                      >
                        {deleting ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="size-4" aria-hidden="true" />
                        )}
                        Borrar
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      <ConfirmModal
        isOpen={confirming !== null}
        onClose={() => setConfirming(null)}
        title="¿Borrar el evento de prueba?"
        message={confirming ? `Se borra “${confirming.event.title}” para todos los testers. No se puede deshacer.` : ""}
        confirmText="Borrar"
        variant="danger"
        isLoading={confirming !== null && testEvents.deletingId === confirming.event.id}
        onConfirm={() => void confirmDelete()}
      />
    </main>
  );
}

"use client";

import { useId, useState, type FormEvent } from "react";
import { Loader2, LocateFixed } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePreciseLocation } from "@/hooks/useTestEvents";
import {
  TEST_EVENT_DEFAULT_DURATION_MS,
  TEST_EVENT_DEFAULT_TITLE,
  TEST_EVENT_LOCATION_MAX,
  TEST_EVENT_RADIUS_DEFAULT,
  TEST_EVENT_RADIUS_MAX,
  TEST_EVENT_RADIUS_MIN,
  TEST_EVENT_TITLE_MAX,
  defaultTestEventTimes,
  formatAccuracy,
  formatCoordinates,
  parseLocalDateTimeInput,
  toLocalDateTimeInput,
  validateTestEventForm,
  type TestEventField,
} from "@/lib/testEvents";
import type { CreateTestEventInput } from "@/types/events";

const fieldClass =
  "w-full h-12 rounded-control border border-line-strong bg-bg px-3.5 text-[15px] text-ink placeholder:text-ink-3 focus:outline-none focus:border-accent aria-[invalid=true]:border-danger";

interface TestEventFormProps {
  onSubmit: (input: CreateTestEventInput) => Promise<unknown>;
  isSubmitting: boolean;
  /** Error del backend al crear (ya en español). */
  submitError: string | null;
}

/** "Nuevo evento de prueba": título, inicio/fin, radio y ubicación (GPS o coordenadas pegadas de Google Maps). */
export function TestEventForm({ onSubmit, isSubmitting, submitError }: TestEventFormProps) {
  const ids = useId();
  const [defaults] = useState(() => defaultTestEventTimes(new Date()));
  const [title, setTitle] = useState(TEST_EVENT_DEFAULT_TITLE);
  const [startsAt, setStartsAt] = useState(defaults.startsAt);
  const [endsAt, setEndsAt] = useState(defaults.endsAt);
  // Mientras no se toque el fin, acompaña al inicio (inicio + 3 h).
  const [endTouched, setEndTouched] = useState(false);
  const [radius, setRadius] = useState(String(TEST_EVENT_RADIUS_DEFAULT));
  const [coordinates, setCoordinates] = useState("");
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [location, setLocation] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const { locate, isLocating, locationError } = usePreciseLocation();

  const validation = validateTestEventForm({ title, startsAt, endsAt, radius, coordinates, location });
  const errors = showErrors && !validation.ok ? validation.errors : {};

  const changeStart = (value: string) => {
    setStartsAt(value);
    if (endTouched) return;
    const start = parseLocalDateTimeInput(value);
    if (start) setEndsAt(toLocalDateTimeInput(new Date(start.getTime() + TEST_EVENT_DEFAULT_DURATION_MS)));
  };

  const fillWithMyLocation = async () => {
    try {
      const fix = await locate();
      setCoordinates(formatCoordinates(fix));
      setAccuracy(fix.accuracy);
    } catch {
      // El texto del error lo muestra el hook.
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setShowErrors(true);
    if (!validation.ok || isSubmitting) return;
    void onSubmit(validation.input).catch(() => undefined);
  };

  const errorOf = (field: TestEventField) =>
    errors[field] ? (
      <span id={`${ids}-${field}-error`} role="alert" className="text-xs text-danger">
        {errors[field]}
      </span>
    ) : null;
  const describedBy = (field: TestEventField, hint?: string) =>
    [hint, errors[field] ? `${ids}-${field}-error` : null].filter(Boolean).join(" ") || undefined;

  const accuracyLabel = formatAccuracy(accuracy);

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-title`} className="text-sm font-semibold">Título</label>
        <input
          id={`${ids}-title`}
          value={title}
          maxLength={TEST_EVENT_TITLE_MAX}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={Boolean(errors.title)}
          aria-describedby={describedBy("title")}
          className={fieldClass}
        />
        {errorOf("title")}
      </div>

      <div className="grid grid-cols-1 gap-[18px] sm:grid-cols-2 sm:gap-3">
        <div className="flex flex-col gap-2 min-w-0">
          <label htmlFor={`${ids}-start`} className="text-sm font-semibold">Inicio</label>
          <input
            id={`${ids}-start`}
            type="datetime-local"
            value={startsAt}
            onChange={(e) => changeStart(e.target.value)}
            aria-invalid={Boolean(errors.startsAt)}
            aria-describedby={describedBy("startsAt")}
            className={`${fieldClass} [color-scheme:dark]`}
          />
          {errorOf("startsAt")}
        </div>
        <div className="flex flex-col gap-2 min-w-0">
          <label htmlFor={`${ids}-end`} className="text-sm font-semibold">Fin</label>
          <input
            id={`${ids}-end`}
            type="datetime-local"
            value={endsAt}
            min={startsAt || undefined}
            onChange={(e) => {
              setEndTouched(true);
              setEndsAt(e.target.value);
            }}
            aria-invalid={Boolean(errors.endsAt)}
            aria-describedby={describedBy("endsAt")}
            className={`${fieldClass} [color-scheme:dark]`}
          />
          {errorOf("endsAt")}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-radius`} className="text-sm font-semibold">Radio de la geocerca</label>
        <div className="relative">
          <input
            id={`${ids}-radius`}
            type="number"
            inputMode="numeric"
            min={TEST_EVENT_RADIUS_MIN}
            max={TEST_EVENT_RADIUS_MAX}
            step={10}
            value={radius}
            onChange={(e) => setRadius(e.target.value)}
            aria-invalid={Boolean(errors.radius)}
            aria-describedby={describedBy("radius", `${ids}-radius-hint`)}
            className={`${fieldClass} pr-12 num-mono`}
          />
          <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-3">m</span>
        </div>
        <span id={`${ids}-radius-hint`} className="text-xs text-ink-3">
          Entre {TEST_EVENT_RADIUS_MIN} y {TEST_EVENT_RADIUS_MAX} metros.
        </span>
        {errorOf("radius")}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-coords`} className="text-sm font-semibold">Ubicación</label>
        <button
          type="button"
          onClick={() => void fillWithMyLocation()}
          disabled={isLocating}
          className="h-12 rounded-control border border-accent/40 bg-accent/10 text-accent text-sm font-semibold inline-flex items-center justify-center gap-2 transition-[transform,background-color] hover:bg-accent/15 active:scale-[0.98] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {isLocating ? (
            <Loader2 className="size-[18px] animate-spin" aria-hidden="true" />
          ) : (
            <LocateFixed className="size-[18px]" aria-hidden="true" />
          )}
          {isLocating ? "Buscando tu ubicación…" : "Usar mi ubicación"}
        </button>
        {locationError && !isLocating && (
          <span role="alert" className="text-xs text-danger">{locationError}</span>
        )}
        <div className="relative">
          <input
            id={`${ids}-coords`}
            value={coordinates}
            onChange={(e) => {
              setCoordinates(e.target.value);
              setAccuracy(null);
            }}
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="-34.9055, -56.1873"
            aria-invalid={Boolean(errors.coordinates)}
            aria-describedby={describedBy("coordinates", `${ids}-coords-hint`)}
            className={cn(fieldClass, "num-mono", accuracyLabel && "pr-20")}
          />
          {accuracyLabel && (
            <span
              aria-label={`Precisión ${accuracyLabel}`}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 h-7 px-2 rounded-full bg-accent/12 text-accent text-xs font-semibold num-mono inline-flex items-center"
            >
              {accuracyLabel}
            </span>
          )}
        </div>
        <span id={`${ids}-coords-hint`} className="text-xs text-ink-3">
          O pegá las coordenadas tal cual las copia Google Maps.
        </span>
        {errorOf("coordinates")}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${ids}-location`} className="text-sm font-semibold">
          Nombre del lugar <span className="font-normal text-ink-3">(opcional)</span>
        </label>
        <input
          id={`${ids}-location`}
          value={location}
          maxLength={TEST_EVENT_LOCATION_MAX}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Ej: Casa"
          aria-invalid={Boolean(errors.location)}
          aria-describedby={describedBy("location")}
          className={fieldClass}
        />
        {errorOf("location")}
      </div>

      {submitError && (
        <p role="alert" className="m-0 rounded-control border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm text-danger">
          {submitError}
        </p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="h-12 rounded-full bg-accent text-on-accent font-bold text-[15px] inline-flex items-center justify-center gap-2 transition-[transform,filter] hover:brightness-95 active:scale-[0.98] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {isSubmitting && <Loader2 className="size-[18px] animate-spin" aria-hidden="true" />}
        {isSubmitting ? "Creando…" : "Crear evento"}
      </button>
    </form>
  );
}

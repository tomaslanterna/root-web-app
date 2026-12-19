"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, FileText, Loader2, MapPin, Search, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useKycGate } from "@/context/KycGateContext";
import { transferErrorText, usePublishTransfer, useSellEvent, useSellEventSearch } from "@/hooks/useTransfers";
import { formatMoney, previewBreakdown } from "@/lib/transfers";
import {
  DELIVERY_OPTIONS,
  TICKETERAS,
  eventSellBlocker,
  normalizeTicketeraSlug,
  parsePriceInput,
  sellableTiers,
  ticketeraFromUrl,
  validateSellForm,
  acceptsScreenshotProof,
  purchaseProofHint,
  type SellDeliveryMethod,
  type SellFormField,
} from "@/lib/transferSell";
import { cn } from "@/lib/utils";

const timeZone = "America/Montevideo";
const dateFormat = new Intl.DateTimeFormat("es-UY", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone });

function formatEventDate(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "Fecha a confirmar";
  return dateFormat.format(date).replace(/\./g, "").replace(/^\w/, (c) => c.toUpperCase());
}

const fieldClass =
  "w-full h-12 px-3.5 rounded-control bg-bg border border-line-strong text-[15px] text-ink placeholder:text-ink-3 outline-none focus:border-accent transition-colors";

interface Props {
  /** El evento si se llegó con `?event=` (por ejemplo, desde el detalle del evento). */
  initialEventId?: string | null;
}

/**
 * Vender una entrada (W3): evento → tanda (con su precio como tope) → precio → entrega y ticketera → comprobante →
 * resumen. Se muestra recién con la identidad verificada y Mercado Pago conectado; igual el backend valida todo.
 */
export function SellTicketForm({ initialEventId = null }: Props) {
  const router = useRouter();
  const { handleKycError } = useKycGate();
  const [eventId, setEventId] = useState<string | null>(initialEventId);
  const [query, setQuery] = useState("");
  const [tierName, setTierName] = useState<string | null>(null);
  const [priceText, setPriceText] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState<SellDeliveryMethod | null>(null);
  // null = la del link de entradas del evento (si se pudo sacar); "" = "Otra" sin escribir todavía.
  const [ticketeraChoice, setTicketeraChoice] = useState<string | null>(null);
  const [otherTicketera, setOtherTicketera] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const search = useSellEventSearch(query, eventId === null);
  const selected = useSellEvent(eventId);
  const event = selected.event;
  const tiers = useMemo(() => (event ? sellableTiers(event) : []), [event]);
  const blocker = event ? eventSellBlocker(event) : null;
  const tier = tiers.find((t) => t.name === tierName) ?? null;
  const suggestedTicketera = ticketeraFromUrl(event?.ticketUrl);
  const isOther = ticketeraChoice === "";
  const ticketera = isOther ? normalizeTicketeraSlug(otherTicketera) : (ticketeraChoice ?? suggestedTicketera);
  const price = parsePriceInput(priceText);
  const { publish, isPublishing, publishError } = usePublishTransfer();

  const errors = validateSellForm({ eventId, tier, priceText, deliveryMethod, ticketera, proof });
  const visibleError = (field: SellFormField) => (showErrors ? errors[field] : undefined);

  const pickEvent = (id: string) => {
    setEventId(id);
    setTierName(null);
    setPriceText("");
    setTicketeraChoice(null);
  };
  const pickTier = (name: string, faceValue: number) => {
    setTierName(name);
    // De entrada, lo que salió (el tope); se puede bajar.
    const current = parsePriceInput(priceText);
    if (current === null || current > faceValue) setPriceText(String(faceValue).replace(".", ","));
  };

  const submit = async () => {
    setShowErrors(true);
    // event.id y no eventId: `?event=` puede traer el slug, y publicar pide el id.
    if (Object.keys(errors).length > 0 || !event || !tier || !price || !deliveryMethod || !ticketera || !proof) return;
    try {
      const transfer = await publish({
        event_id: event.id,
        ticket_tier_name: tier.name,
        price,
        ticketera,
        delivery_method: deliveryMethod,
        proof,
      });
      router.push(`/transfers/${transfer.id}`);
    } catch (error) {
      handleKycError(error);
    }
  };

  // 1. Evento
  if (!eventId) {
    return (
      <div className="flex flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">Buscar el evento</span>
          <Search className="size-4 text-ink-3 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscá el evento"
            className={cn(fieldClass, "pl-10")}
            autoComplete="off"
          />
        </label>
        {search.isLoading ? (
          <p className="m-0 text-sm text-ink-2 flex items-center gap-2 px-1">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Buscando…
          </p>
        ) : search.loadError ? (
          <p className="m-0 text-sm text-danger px-1" role="alert">
            {transferErrorText(search.loadError, "No pudimos cargar los eventos. Revisá tu conexión.")}
          </p>
        ) : search.events.length === 0 ? (
          <p className="m-0 text-sm text-ink-2 px-1">No encontramos eventos próximos en Uruguay con ese nombre.</p>
        ) : (
          <ul className="list-none m-0 p-0 flex flex-col gap-2">
            {search.events.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => pickEvent(item.id)}
                  className="w-full text-left rounded-control bg-surface border border-line px-3.5 py-3 hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className="block font-bold text-[15px] text-ink truncate">{item.title}</span>
                  <span className="block text-xs text-ink-2 truncate">
                    {formatEventDate(item.date)}
                    {item.location ? ` · ${item.location}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  const breakdown = tier && price ? previewBreakdown(price, tier.currency) : null;

  return (
    <div className="flex flex-col gap-5">
      {/* Evento elegido */}
      <div className="rounded-control bg-surface border border-line px-3.5 py-3 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {selected.isLoading ? (
            <p className="m-0 text-sm text-ink-2 flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Cargando el evento…
            </p>
          ) : event ? (
            <>
              <p className="m-0 font-bold text-[15px] text-ink truncate">{event.title}</p>
              <p className="m-0 text-xs text-ink-2 flex items-center gap-1.5">
                <CalendarDays className="size-3.5 shrink-0" aria-hidden="true" /> {formatEventDate(event.date)}
              </p>
              {event.location && (
                <p className="m-0 text-xs text-ink-2 flex items-center gap-1.5 truncate">
                  <MapPin className="size-3.5 shrink-0" aria-hidden="true" /> {event.location}
                </p>
              )}
            </>
          ) : (
            <p className="m-0 text-sm text-danger" role="alert">
              {transferErrorText(selected.loadError, "No pudimos cargar el evento.")}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setEventId(null);
            setTierName(null);
          }}
          className="text-sm font-semibold text-accent shrink-0 px-1 py-0.5 focus-visible:outline-2 focus-visible:outline-accent rounded"
        >
          Cambiar
        </button>
      </div>

      {event && blocker && (
        <p className="m-0 text-sm text-ink-2 rounded-control border border-line px-3.5 py-3" role="status">
          {blocker}
        </p>
      )}

      {event && !blocker && (
        <>
          {/* 2. Tanda */}
          <fieldset className="m-0 p-0 border-0 flex flex-col gap-2">
            <legend className="text-sm font-bold text-ink mb-2">¿Qué entrada tenés?</legend>
            {tiers.map((t) => (
              <label
                key={t.name}
                className={cn(
                  "flex items-center gap-3 rounded-control border px-3.5 py-3 cursor-pointer transition-colors",
                  tierName === t.name ? "border-accent bg-accent/10" : "border-line bg-surface hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name="tier"
                  value={t.name}
                  checked={tierName === t.name}
                  onChange={() => pickTier(t.name, t.faceValue)}
                  className="accent-[var(--color-accent)] size-4"
                />
                <span className="flex-1 min-w-0 text-[15px] text-ink truncate">{t.name}</span>
                <span className="text-sm text-ink-2 num-mono">{formatMoney(t.faceValue, t.currency)}</span>
              </label>
            ))}
            {visibleError("tier") && <FieldError>{visibleError("tier")}</FieldError>}
          </fieldset>

          {/* 3. Precio */}
          <label className="flex flex-col gap-2">
            <span className="text-sm font-bold text-ink">Precio</span>
            <input
              type="text"
              inputMode="decimal"
              value={priceText}
              onChange={(e) => setPriceText(e.target.value)}
              placeholder={tier ? String(tier.faceValue) : "Elegí la tanda primero"}
              disabled={!tier}
              className={cn(fieldClass, "num-mono", visibleError("price") && "border-danger")}
              aria-invalid={Boolean(visibleError("price"))}
            />
            {tier && (
              <span className="text-xs text-ink-2">
                Hasta {formatMoney(tier.faceValue, tier.currency)}, lo que salió la entrada. En root no se revende más caro.
              </span>
            )}
            {visibleError("price") && <FieldError>{visibleError("price")}</FieldError>}
          </label>

          {/* 4. Entrega */}
          <fieldset className="m-0 p-0 border-0 flex flex-col gap-2">
            <legend className="text-sm font-bold text-ink mb-2">¿Cómo la entregás?</legend>
            {DELIVERY_OPTIONS.map((option) => (
              <label
                key={option.value}
                className={cn(
                  "flex items-start gap-3 rounded-control border px-3.5 py-3 cursor-pointer transition-colors",
                  deliveryMethod === option.value ? "border-accent bg-accent/10" : "border-line bg-surface hover:bg-surface-2",
                )}
              >
                <input
                  type="radio"
                  name="delivery"
                  value={option.value}
                  checked={deliveryMethod === option.value}
                  onChange={() => setDeliveryMethod(option.value)}
                  className="accent-[var(--color-accent)] size-4 mt-1"
                />
                <span className="flex flex-col">
                  <span className="text-[15px] text-ink">{option.title}</span>
                  <span className="text-xs text-ink-2">{option.detail}</span>
                </span>
              </label>
            ))}
            {visibleError("deliveryMethod") && <FieldError>{visibleError("deliveryMethod")}</FieldError>}
          </fieldset>

          {/* 5. Ticketera */}
          <fieldset className="m-0 p-0 border-0 flex flex-col gap-2">
            <legend className="text-sm font-bold text-ink mb-2">¿En qué ticketera la compraste?</legend>
            <div className="flex flex-wrap gap-2">
              {TICKETERAS.map((t) => (
                <Chip key={t.slug} active={!isOther && ticketera === t.slug} onClick={() => setTicketeraChoice(t.slug)}>
                  {t.label}
                </Chip>
              ))}
              {suggestedTicketera && !TICKETERAS.some((t) => t.slug === suggestedTicketera) && (
                <Chip active={!isOther && ticketera === suggestedTicketera} onClick={() => setTicketeraChoice(suggestedTicketera)}>
                  {suggestedTicketera}
                </Chip>
              )}
              <Chip active={isOther} onClick={() => setTicketeraChoice("")}>
                Otra
              </Chip>
            </div>
            {isOther && (
              <input
                type="text"
                value={otherTicketera}
                onChange={(e) => setOtherTicketera(e.target.value)}
                placeholder="Nombre de la ticketera"
                className={fieldClass}
                autoComplete="off"
              />
            )}
            {visibleError("ticketera") && <FieldError>{visibleError("ticketera")}</FieldError>}
          </fieldset>

          {/* 6. Comprobante */}
          <div className="flex flex-col gap-2">
            <span className="text-sm font-bold text-ink">Comprobante de compra</span>
            <span className="text-xs text-ink-2">
              {purchaseProofHint(ticketera)}
            </span>
            <span className="text-xs text-ink-2">
              Cada publicación es una entrada. Con una compra de varias, publicás de a una con el mismo comprobante, hasta
              las que compraste de esa tanda.
            </span>
            <input
              ref={fileInput}
              type="file"
              accept={acceptsScreenshotProof(ticketera) ? "image/*,application/pdf,.pdf,message/rfc822,.eml" : "application/pdf,.pdf,message/rfc822,.eml"}
              className="sr-only"
              onChange={(e) => {
                setProof(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            {proof ? (
              <div className="flex items-center gap-3 rounded-control border border-line bg-surface px-3.5 py-3">
                <FileText className="size-5 text-accent shrink-0" aria-hidden="true" />
                <span className="flex-1 min-w-0 text-sm text-ink truncate">{proof.name}</span>
                <button
                  type="button"
                  onClick={() => setProof(null)}
                  aria-label="Sacar el comprobante"
                  className="size-8 rounded-full flex items-center justify-center text-ink-2 hover:bg-surface-2"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <Button variant="secondary" size="full" onClick={() => fileInput.current?.click()}>
                <Upload className="size-4" aria-hidden="true" /> {acceptsScreenshotProof(ticketera) ? "Subir captura" : "Subir PDF o mail"}
              </Button>
            )}
            {visibleError("proof") && <FieldError>{visibleError("proof")}</FieldError>}
          </div>

          {/* 7. Resumen */}
          {breakdown && (
            <section className="rounded-card bg-surface border border-line p-4.5 flex flex-col gap-2 text-sm" aria-label="Resumen">
              <Row label="Precio de la entrada" value={formatMoney(breakdown.price, breakdown.currency)} />
              <Row label="Cargo de servicio (lo paga quien compra)" value={formatMoney(breakdown.serviceFee, breakdown.currency)} />
              <Row label="Quien compra paga" value={formatMoney(breakdown.total, breakdown.currency)} />
              <div className="h-px bg-line my-1" />
              <Row label="Vos recibís en Mercado Pago" value={formatMoney(breakdown.price, breakdown.currency)} strong />
              <p className="m-0 text-xs text-ink-2">
                Cuando te paguen tenés 24 horas para entregarla (o hasta 6 horas antes del evento). Si no, se le devuelve
                el pago a quien la compró.
              </p>
            </section>
          )}

          {publishError && (
            <p className="m-0 text-sm text-danger" role="alert">
              {transferErrorText(publishError, "No se pudo publicar la entrada. Probá de nuevo.")}
            </p>
          )}
          <Button size="full" onClick={() => void submit()} disabled={isPublishing}>
            {isPublishing ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Revisando el comprobante…
              </>
            ) : (
              "Publicar entrada"
            )}
          </Button>
        </>
      )}
    </div>
  );
}

function FieldError({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-xs text-danger" role="alert">
      {children}
    </span>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-9 px-3.5 rounded-full border text-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent",
        active ? "border-accent bg-accent/10 text-ink" : "border-line bg-surface text-ink-2 hover:bg-surface-2",
      )}
    >
      {children}
    </button>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className={strong ? "font-bold text-ink" : "text-ink-2"}>{label}</span>
      <span className={cn("num-mono", strong ? "font-bold text-ink" : "text-ink")}>{value}</span>
    </div>
  );
}

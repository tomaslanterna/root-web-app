"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useBackNavigation } from "@/hooks/useBackNavigation";
import { SwipeBack } from "@/components/ui/SwipeBack";
import { DEFAULT_SERVICE_FEE_PERCENT, RESERVATION_MINUTES } from "@/lib/transfers";

/**
 * /transfers/help (W7): cómo funciona Transfers, con las mismas reglas que aplica el backend (plazos de
 * `docs/plan-transferencias-mp-split.md` §5). Si cambia un plazo en el backend, cambia acá.
 */
const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "Comprar",
    items: [
      "Ves el precio de la entrada, el cargo de servicio y el total antes de comprar. Nunca se revende más caro que en la ticketera.",
      `Al tocar "Comprar" la entrada queda reservada para vos ${RESERVATION_MINUTES} minutos, para que pagues con Mercado Pago.`,
      "Quien vende tiene 24 horas desde que pagás para entregártela, o hasta 6 horas antes del evento. Si no lo hace, te devolvemos el total.",
      "Si la entrada no funciona, podés reclamar desde la transferencia hasta 24 horas después del evento. Si no reclamás, la transfer se cierra sola.",
    ],
  },
  {
    title: "Vender",
    items: [
      "Conectás tu cuenta de Mercado Pago de Uruguay y verificás tu identidad, una sola vez.",
      "Elegís el evento y la tanda. El precio puede ser como mucho lo que salió la entrada en la ticketera.",
      "Subís el comprobante de compra: el PDF o el mail original de la ticketera, no una captura. Se publica solo si es de ese evento, de esa tanda y con el precio de la tanda. Entraste no da comprobante: ahí vale una captura de la compra en su app, y quien compra ve que el comprobante no está verificado.",
      "Cada publicación es una entrada. Con una compra de varias publicás de a una, con el mismo comprobante, hasta las que compraste de esa tanda. Un comprobante no se puede usar para más entradas que esas, tampoco desde otra cuenta.",
      "Cuando te pagan, la plata entra directo en tu cuenta de Mercado Pago: recibís el precio que pusiste, entero.",
      "Entregás la entrada a tiempo: a su nombre en la ticketera, o subiendo el archivo o el QR.",
    ],
  },
  {
    title: "La plata",
    items: [
      "Se paga siempre con Mercado Pago. root nunca tiene la plata: va de quien compra a quien vende.",
      `El cargo de servicio (${DEFAULT_SERVICE_FEE_PERCENT} % del precio) lo paga quien compra y es lo único que cobra root.`,
      "Si la entrada no se entrega a tiempo, o si un reclamo sale a favor de quien compró, Mercado Pago le devuelve el total desde la cuenta de quien vendió.",
    ],
  },
  {
    title: "Reclamos",
    items: [
      "Quien compra cuenta qué pasó y puede sumar capturas o un PDF.",
      "Quien vende puede responder una vez, dentro de las 48 horas.",
      "El equipo de root revisa las dos partes y decide si se devuelve el pago o se cierra la transfer. Las dos partes ven la decisión y el motivo.",
    ],
  },
  {
    title: "Por ahora",
    items: [
      "Solo entradas de eventos en Uruguay, en pesos uruguayos o en dólares.",
      "No se pueden revender cortesías ni canjes.",
    ],
  },
];

export default function TransfersHelpPage() {
  const goBack = useBackNavigation("/transfers");

  return (
    <main className="min-h-[100dvh] bg-bg text-ink flex flex-col pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-16">
      <header className="sticky top-0 z-30 w-full bg-bg border-b border-line">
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
          <h1 className="font-display header-title-fit m-0 flex-1 min-w-0">Cómo funciona</h1>
        </div>
      </header>

      <div className="w-full max-w-2xl mx-auto px-4 py-5 flex flex-col gap-6">
        {SECTIONS.map((section) => (
          <section key={section.title} className="flex flex-col gap-2.5">
            <h2 className="m-0 text-[13px] font-bold uppercase tracking-wide text-ink-3">{section.title}</h2>
            <ul className="m-0 pl-5 flex flex-col gap-2 text-sm text-ink-2 leading-relaxed">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
        <p className="m-0 text-sm text-ink-2">
          ¿Algo no salió bien?{" "}
          <Link href="/support" className="text-ink underline underline-offset-4">
            Escribinos
          </Link>
          .
        </p>
      </div>
    </main>
  );
}

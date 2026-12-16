import { cn } from "@/lib/utils";

export interface FinderStep {
  title: string;
  body: string;
}

/** Pasos numerados (1, 2, 3) debajo del radar: cómo se usa "Buscar a la crew". */
export function FinderSteps({ steps, className }: { steps: FinderStep[]; className?: string }) {
  return (
    <ol className={cn("m-0 flex list-none flex-col gap-4 p-0", className)}>
      {steps.map((step, index) => (
        <li key={step.title} className="flex items-start gap-3.5">
          <span
            aria-hidden="true"
            className="num-mono flex size-8 shrink-0 items-center justify-center rounded-full border border-accent/50 text-[14px] font-semibold text-accent"
          >
            {index + 1}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5 pt-1">
            <span className="text-[15px] font-semibold leading-tight">
              <span className="sr-only">Paso {index + 1}: </span>
              {step.title}
            </span>
            <span className="text-[13px] leading-snug text-ink-2">{step.body}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

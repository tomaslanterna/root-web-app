import Link from "next/link";
import type { ComponentType, SVGProps } from "react";
import { ScreenTitle } from "@/components/ui/ScreenTitle";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { cn } from "@/lib/utils";

interface AccountRequiredScreenProps {
  /** Título de la pestaña (el mismo encabezado que ve quien tiene sesión). */
  title: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/**
 * Pestañas que piden cuenta (Crews, Comunidades) vistas sin sesión. Ocupa exactamente la pantalla, sin scroll:
 * es `fixed` y deja libre el lugar del dock de abajo.
 */
export function AccountRequiredScreen({ title, icon: Icon }: AccountRequiredScreenProps) {
  const buttonBase =
    "flex h-12 w-full items-center justify-center rounded-control text-[15px] font-semibold transition-[background-color,transform] duration-200 ease-out active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden overscroll-none bg-bg text-ink">
      <SectionGlow />
      <header className="relative shrink-0 border-b border-line">
        <div className="mx-auto w-full max-w-6xl px-5 pb-3 pt-[calc(0.75rem+var(--root-safe-top))] md:px-8 md:pt-24">
          <ScreenTitle>{title}</ScreenTitle>
        </div>
      </header>

      <main className="relative flex min-h-0 flex-1 items-center justify-center px-6 pb-[calc(var(--root-mobile-nav-clearance)+1rem)] md:pb-12">
        <section aria-labelledby="account-required-title" className="flex w-full max-w-sm flex-col items-center text-center motion-safe:animate-fade-in">
          <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border border-accent/25 bg-accent/10">
            <Icon className="size-8 text-accent" aria-hidden="true" />
          </div>
          <h2 id="account-required-title" className="m-0 text-balance font-display text-[22px] leading-tight md:text-[26px]">
            Necesitás tener una cuenta o estar logueado para ver esta funcionalidad
          </h2>
          <p className="m-0 mt-3 text-[15px] leading-relaxed text-ink-2">Iniciá sesión o creá una cuenta.</p>
          <div className="mt-8 flex w-full flex-col gap-3">
            <Link href="/login" className={cn(buttonBase, "bg-accent text-on-accent hover:bg-accent-hover")}>
              Iniciar sesión
            </Link>
            <Link href="/register" className={cn(buttonBase, "border border-line-strong bg-surface-2 text-ink hover:bg-[#23272D]")}>
              Crear cuenta
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

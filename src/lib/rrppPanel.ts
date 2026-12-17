import type { RrppFunnel } from "@/types/rrpp";

export interface FunnelStep {
  key: "referred" | "going" | "arrived";
  label: string;
  value: number;
  /** Ancho de la barra (0–100) respecto de los que trajo. */
  percent: number;
  /** "75% de los que trajiste" para los pasos 2 y 3 (null en el primero o sin gente). */
  rate: string | null;
}

/** Los tres pasos del embudo del panel RRPP: trajiste → con "voy" → llegaron. */
export function funnelSteps(funnel: RrppFunnel): FunnelStep[] {
  const referred = Math.max(0, funnel.referred || 0);
  const pct = (value: number) => (referred > 0 ? Math.min(100, Math.round((Math.max(0, value) / referred) * 100)) : 0);
  const rate = (value: number) => (referred > 0 ? `${pct(value)}% del total` : null);
  return [
    { key: "referred", label: "Trajiste", value: referred, percent: referred > 0 ? 100 : 0, rate: null },
    { key: "going", label: "Con voy", value: Math.max(0, funnel.going || 0), percent: pct(funnel.going), rate: rate(funnel.going) },
    { key: "arrived", label: "Llegaron", value: Math.max(0, funnel.arrived || 0), percent: pct(funnel.arrived), rate: rate(funnel.arrived) },
  ];
}

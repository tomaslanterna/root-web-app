"use client";

import { useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useCommunityModeration } from "@/hooks/useCommunityModeration";
import { INFO_ROW, INFO_SECTION } from "./infoStyles";

export function CommunityModeration({ communityId }: { communityId: string }) {
  const [open, setOpen] = useState(false);
  const { reports, meta, load, review, isLoading, isReviewing, error } = useCommunityModeration(communityId);
  return <section className={INFO_SECTION}>
    <button type="button" aria-expanded={open} onClick={() => { setOpen(!open); if (!open) void load(0).catch(() => undefined); }} className={`${INFO_ROW} w-full text-left text-[15px] font-medium text-white`}><ShieldAlert className="size-5 text-[#D4FF00]" aria-hidden="true" /><span className="flex-1">Revisar reportes</span>{open && <span className="text-[13px] tabular-nums text-white/45">{meta.total}</span>}</button>
    {open && <div className="space-y-3 border-t border-white/[0.06] p-4">
      <p className="text-xs text-neutral-500">Marcar como revisado o descartar no elimina el contenido.</p>
      {error && <div role="alert" className="text-xs text-red-400">No pudimos actualizar los reportes. <button onClick={() => void load(0).catch(() => undefined)} className="underline">Reintentar</button></div>}
      {isLoading && <p className="text-xs text-neutral-400">Cargando…</p>}
      {!isLoading && !error && reports.length === 0 && <p className="text-sm text-neutral-400">No hay reportes pendientes.</p>}
      {reports.map((report) => <article key={report.id} className="space-y-2 rounded-xl bg-white/[0.04] p-3.5">
        <p className="text-xs font-bold">{report.reporterName} · {report.reason === "spam" ? "Spam" : report.reason === "abuse" ? "Abuso" : "Otro motivo"} · {report.targetType === "post" ? "Anuncio" : "Comentario"}</p>
        <p className="text-[10px] text-neutral-500">{new Date(report.createdAt).toLocaleString("es-UY")}</p>
        <p className="break-words whitespace-pre-wrap text-sm text-neutral-300">{report.content}</p>
        {report.details && <p className="break-words text-xs text-neutral-400">Detalles: {report.details}</p>}
        {report.targetType === "post" && <Link href={`/posts/${report.targetId}`} className="block text-xs text-[#D4FF00]">Ver publicación</Link>}
        <div className="flex flex-wrap gap-2"><Button size="sm" disabled={isReviewing} onClick={() => void review({ id: report.id, status: "reviewed" }).catch(() => undefined)}>Revisado</Button><Button size="sm" variant="outline" disabled={isReviewing} onClick={() => void review({ id: report.id, status: "dismissed" }).catch(() => undefined)}>Descartar</Button></div>
      </article>)}
      {meta.hasMore && <Button variant="outline" disabled={isLoading} onClick={() => void load(reports.length).catch(() => undefined)}>Cargar más reportes</Button>}
    </div>}
  </section>;
}

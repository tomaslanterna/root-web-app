"use client";

import { FormEvent, useEffect, useState } from "react";
import type { AxiosError } from "axios";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Users, X } from "lucide-react";
import { CommunitiesEmptyState } from "@/components/communities/CommunitiesEmptyState";
import { CommunityList } from "@/components/communities/CommunityList";
import { AccountRequiredScreen } from "@/components/ui/AccountRequiredScreen";
import { Button } from "@/components/ui/Button";
import { SearchButton } from "@/components/ui/SearchButton";
import { useAuth } from "@/context/AuthContext";
import { useCommunityDirectory, useCreateCommunity } from "@/hooks/useCommunities";
import type { CommunityFilters, CreateCommunityInput } from "@/types/communities";
import { TabIndicator } from "@/components/ui/TabIndicator";
import { useSheetDragToClose } from "@/hooks/useSheetDragToClose";
import { canCreateCommunity } from "@/lib/communityPermissions";

const PAGE_SIZE = 12;

function createCommunityErrorMessage(error: unknown): string {
  const response = (error as AxiosError<{ message?: string }> | undefined)?.response;
  if (response?.status === 422) return "El nombre o la descripción infringen las normas de la comunidad. Cambialos y probá de nuevo.";
  if (response?.status === 403) return "Solo los RRPP pueden crear comunidades.";
  if (response?.status === 400) return response.data?.message || "Revisá los datos e intentá de nuevo.";
  return "No pudimos crear la comunidad. Intentá de nuevo.";
}
const emptyCommunity: CreateCommunityInput = {
  name: "",
  category: "electrónica",
  zone: "",
  countryId: "UY",
  description: "",
};

export default function CommunitiesPage() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [scope, setScope] = useState<"mine" | "explore">("explore");
  const [showCreate, setShowCreate] = useState(false);
  const createSheet = useSheetDragToClose(() => setShowCreate(false));
  const [form, setForm] = useState<CreateCommunityInput>(emptyCommunity);
  const { communities, meta, loadedScope, load, isLoading, error } = useCommunityDirectory();
  // Crear comunidades es de los RRPP (y ADMIN): quien la crea queda como dueño y la gestiona. El resto no ve el banner ni la hoja.
  const canCreate = canCreateCommunity(user);

  // Sin la respuesta de esta pestaña se muestra el esqueleto: si no, el estado vacío aparecía un instante al entrar.
  const isPending = loadedScope !== scope || (isLoading && communities.length === 0);

  useEffect(() => {
    if (!user) return;
    void load({ scope, limit: PAGE_SIZE, offset: 0 }).catch(() => undefined);
  }, [load, scope, user]);

  const directoryFilters: CommunityFilters = { scope, limit: PAGE_SIZE, offset: 0 };

  const creator = useCreateCommunity((community) => {
    setShowCreate(false);
    setForm(emptyCommunity);
    // Quien la crea queda como miembro, y "Descubrir" muestra solo las comunidades donde no estás: al volver, la
    // nueva tiene que verse en "Mis comunidades".
    setScope("mine");
    router.push(`/communities/${community.slug || community.id}?origin=%2Fcommunities`);
  });

  const handleOpenCreate = () => setShowCreate(true);

  const loadMore = () => {
    void load({ ...directoryFilters, offset: communities.length }, true).catch(() => undefined);
  };

  const submitCommunity = (event: FormEvent) => {
    event.preventDefault();
    void creator.create(form).catch(() => undefined);
  };

  // Sin sesión: la pestaña se ve en el dock, pero adentro pide cuenta.
  if (!authLoading && !user) {
    return <AccountRequiredScreen title="Comunidades" icon={Users} />;
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-bg pb-[calc(var(--root-mobile-nav-clearance)+1rem)] text-ink md:pb-16">
      <header className="sticky top-0 z-30 border-b border-line bg-bg/92 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pb-4 pt-[calc(0.75rem+var(--root-safe-top))] md:px-8 md:pt-6">
          <div className="min-w-0">
            <h1 className="m-0 font-display header-title-fit">Comunidades</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <SearchButton />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 pt-5 md:px-8">
        {/* Banner para crear comunidad idéntico al de /match (solo RRPP y ADMIN). Siempre visible, en las dos pestañas. */}
        {canCreate && (
          <div className="px-3.5 py-3 rounded-2xl bg-black text-white border-[1.5px] border-white grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5">
            <span className="font-display text-base whitespace-nowrap">Armá tu comunidad</span>
            <button
              type="button"
              onClick={handleOpenCreate}
              aria-label="Crear comunidad"
              className="col-start-2 row-span-2 row-start-1 self-center shrink-0 h-10 px-3 rounded-xl bg-white text-black text-[13px] font-semibold flex items-center gap-1 whitespace-nowrap hover:bg-ink active:scale-[0.97] transition-[background-color,transform] focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 cursor-pointer"
            >
              <Plus className="size-4" strokeWidth={2.4} aria-hidden="true" /> Crear
            </button>
            <span className="col-start-1 text-sm font-medium leading-snug text-white">
              Tu espacio para conectar y compartir
            </span>
          </div>
        )}

        <div className="flex items-end justify-between gap-4 border-b border-line">
          <div role="tablist" aria-label="Comunidades" className="relative flex min-w-0 gap-5">
            <TabIndicator variant="underline" />
            {(["explore", "mine"] as const).map((tab) => (
              <button key={tab} type="button" role="tab" aria-selected={scope === tab} disabled={isLoading} onClick={() => setScope(tab)} className={`relative h-11 whitespace-nowrap text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-accent ${scope === tab ? "text-ink" : "text-ink-3 hover:text-ink-2"}`}>
                {tab === "mine" ? "Mis comunidades" : "Descubrir"}
              </button>
            ))}
          </div>
          {!isPending && !error && meta.total > 0 && <span className="label-mono mb-3 shrink-0 text-ink-3">{meta.total} {meta.total === 1 ? "comunidad" : "comunidades"}</span>}
        </div>

        {error && communities.length === 0 ? (
          <section className="py-16 text-center">
            <p className="m-0 text-base font-semibold">No pudimos cargar las comunidades.</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => void load(directoryFilters).catch(() => undefined)}>Reintentar</Button>
          </section>
        ) : (
          <CommunityList
            key={scope}
            communities={communities}
            isLoading={isPending}
            empty={<CommunitiesEmptyState scope={scope} canCreate={canCreate} onExplore={() => setScope("explore")} />}
          />
        )}

        {meta.hasMore && (
          <div className="flex justify-center pt-2">
            <Button variant="secondary" onClick={loadMore} disabled={isLoading}>
              {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Ver más
            </Button>
          </div>
        )}
      </main>

      {showCreate && canCreate && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4" role="presentation">
          <div className="absolute inset-0" aria-hidden="true" onClick={() => setShowCreate(false)} />
          <section role="dialog" aria-modal="true" aria-labelledby="create-community-title" style={createSheet.sheetStyle} className="relative max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border border-white/10 bg-[#111419] px-5 pt-2 pb-[calc(1.25rem+var(--root-safe-bottom))] shadow-2xl sm:rounded-[28px] sm:p-6">
            {/* Barrita y título: deslizar hacia abajo cierra la hoja (en desktop es un diálogo con X). */}
            <div {...createSheet.handleProps} className="-mx-5 px-5 pb-6 pt-1 flex flex-col gap-3 touch-none sm:contents">
            <span aria-hidden="true" className="self-center w-10 h-[5px] rounded-full bg-white/20 sm:hidden" />
            <div className="flex items-start justify-between gap-4 sm:mb-6">
              <div>
                <span className="label-mono text-accent">Nueva escena</span>
                <h2 id="create-community-title" className="mt-1 text-2xl font-bold tracking-tight">Crear comunidad</h2>
                <p className="mt-1 text-sm text-ink-2">Vas a quedar como RRPP y primer integrante.</p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="hidden sm:flex size-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-ink-2 hover:text-ink" aria-label="Cerrar"><X className="size-5" aria-hidden="true" /></button>
            </div>
            </div>

            <form onSubmit={submitCommunity} className="space-y-4">
              <label className="block space-y-1.5 text-sm font-semibold">Nombre
                <input required minLength={3} maxLength={80} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Ej. Techno del Este" className="h-12 w-full rounded-xl border border-line-strong bg-bg px-4 text-ink outline-none placeholder:text-ink-3 focus:border-accent" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5 text-sm font-semibold">Estilo
                  <select value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} className="h-12 w-full rounded-xl border border-line-strong bg-bg px-3 text-ink outline-none focus:border-accent">
                    <option value="electrónica">Electrónica</option><option value="general">General</option>
                  </select>
                </label>
                <label className="block space-y-1.5 text-sm font-semibold">Zona
                  <input maxLength={80} value={form.zone} onChange={(event) => setForm((current) => ({ ...current, zone: event.target.value }))} placeholder="Montevideo" className="h-12 w-full rounded-xl border border-line-strong bg-bg px-4 text-ink outline-none placeholder:text-ink-3 focus:border-accent" />
                </label>
              </div>
              <label className="block space-y-1.5 text-sm font-semibold">Descripción
                <textarea required maxLength={500} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} placeholder="Contá de qué se trata y qué van a encontrar." className="min-h-28 w-full resize-none rounded-xl border border-line-strong bg-bg px-4 py-3 text-ink outline-none placeholder:text-ink-3 focus:border-accent" />
              </label>
              {creator.error && <p role="alert" className="text-sm text-danger">{createCommunityErrorMessage(creator.error)}</p>}
              <Button type="submit" size="full" disabled={creator.isCreating}>{creator.isCreating && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Crear comunidad</Button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

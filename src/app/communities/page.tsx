"use client";

import { TabScreen } from "@/components/TabScreen";
import { FormEvent, useEffect, useState } from "react";
import type { AxiosError } from "axios";
import { useRouter } from "next/navigation";
import { Loader2, Users } from "lucide-react";
import { CommunitiesEmptyState } from "@/components/communities/CommunitiesEmptyState";
import { CommunitiesNoResults } from "@/components/communities/CommunitiesNoResults";
import { CommunityList } from "@/components/communities/CommunityList";
import { AccountRequiredScreen } from "@/components/ui/AccountRequiredScreen";
import { Button } from "@/components/ui/Button";
import { ScreenTitle } from "@/components/ui/ScreenTitle";
import { SearchField } from "@/components/ui/SearchField";
import { HeaderGlass } from "@/components/ui/HeaderGlass";
import { SectionGlow } from "@/components/ui/SectionGlow";
import { useAuth } from "@/context/AuthContext";
import { useScreenState } from "@/hooks/useScreenState";
import { useCommunityDirectory, useCreateCommunity } from "@/hooks/useCommunities";
import type { CommunityFilters, CreateCommunityInput } from "@/types/communities";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { canCreateCommunity } from "@/lib/communityPermissions";
import { matchesSearch } from "@/lib/textSearch";

const PAGE_SIZE = 12;
/** Al buscar se trae lo que falta del directorio de a páginas grandes (el máximo del backend). */
const SEARCH_PAGE_SIZE = 50;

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
  return (
    <TabScreen tab="/communities">
      <CommunitiesScreen />
    </TabScreen>
  );
}

function CommunitiesScreen() {
  const router = useRouter();
  const { user, isLoading: authLoading } = useAuth();
  const [scope, setScope] = useScreenState<"mine" | "explore">(`communities-tab:${user?.id ?? ""}`, "explore");
  const [search, setSearch] = useScreenState(`communities-search:${user?.id ?? ""}`, "");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<CreateCommunityInput>(emptyCommunity);
  const { communities, meta, loadedScope, load, isLoading, error } = useCommunityDirectory(scope);
  // Crear comunidades es de los RRPP (y ADMIN): quien la crea queda como dueño y la gestiona. El resto no ve el banner ni la hoja.
  const canCreate = canCreateCommunity(user);

  // Sin la respuesta de esta pestaña se muestra el esqueleto: si no, el estado vacío aparecía un instante al entrar.
  const isPending = loadedScope !== scope;

  useEffect(() => {
    if (!user) return;
    void load({ scope, limit: PAGE_SIZE, offset: 0 }).catch(() => undefined);
  }, [load, scope, user]);

  const directoryFilters: CommunityFilters = { scope, limit: PAGE_SIZE, offset: 0 };

  // El buscador filtra acá: el `query` del backend mira nombre y descripción, no género ni ciudad. Si el directorio no
  // está entero, al buscar se trae el resto; si una página falla, se corta y queda "Ver más".
  const isSearching = search.trim() !== "";
  const results = isSearching
    ? communities.filter((community) => matchesSearch(search, [community.name, community.category, community.zone]))
    : communities;
  const resultCount = isSearching ? results.length : meta.total;
  const isCompleting = isSearching && !isPending && meta.hasMore && !error;

  useEffect(() => {
    if (!isCompleting || isLoading) return;
    void load({ scope, limit: SEARCH_PAGE_SIZE, offset: communities.length }, true).catch(() => undefined);
  }, [communities.length, isCompleting, isLoading, load, scope]);

  const creator = useCreateCommunity((community) => {
    setShowCreate(false);
    setForm(emptyCommunity);
    // Quien la crea queda como miembro, y "Descubrir" muestra solo las comunidades donde no estás: al volver, la
    // nueva tiene que verse en "Mis comunidades".
    setScope("mine");
    setSearch("");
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
      <SectionGlow fixed />
      {/* El encabezado de la home con el nombre de la pestaña en lugar del logo. Desde md ya está la barra de arriba (BottomNav). */}
      <header
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className="sticky top-0 z-40 w-full md:hidden"
      >
        <HeaderGlass />
        {/* Sin botones: el buscador propio va debajo del título. `min-h-11` conserva el alto de las otras pestañas. */}
        <div className="box-content flex min-h-11 items-center px-5 pb-3 pt-[calc(0.75rem+var(--root-safe-top))]">
          <ScreenTitle>Comunidades</ScreenTitle>
        </div>
      </header>

      <main className="relative z-[1] mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 md:px-6">
        {/* En el celular el título va en el encabezado de arriba. */}
        <ScreenTitle className="hidden md:mt-6 md:flex lg:mt-2">Comunidades</ScreenTitle>

        <SearchField
          value={search}
          onChange={setSearch}
          label="Buscar comunidades"
          placeholder="Nombre, género o ciudad"
          className="mt-1.5 md:mt-5 md:max-w-md"
        />

        {/* Crear comunidad (solo RRPP y ADMIN), con la tarjeta de organizadores de la home. Siempre visible, en las dos pestañas. */}
        {canCreate && (
          <button
            type="button"
            onClick={handleOpenCreate}
            aria-label="Crear comunidad"
            aria-haspopup="dialog"
            className="org-cta mt-3.5 flex shrink-0 cursor-pointer items-center gap-3 px-3 text-left transition-transform active:scale-[0.99] motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="org-cta__icon flex shrink-0 items-center justify-center" aria-hidden="true">
              <Users className="size-[19px]" strokeWidth={2.2} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-px">
              <span className="truncate text-[15px] font-semibold leading-tight text-[#F5F5F7]">Armá tu comunidad</span>
              <span className="truncate text-[13px] leading-tight text-[#8E8E93]">Juntá a tu gente</span>
            </span>
            <span className="liquid-btn inline-flex shrink-0 items-center justify-center" aria-hidden="true">Crear</span>
          </button>
        )}

        {/* Los chips de vidrio de la home: el elegido va en lima. */}
        <div className="flex items-center justify-between gap-3 pb-5 pt-3.5">
          <div role="tablist" aria-label="Comunidades" className="flex min-w-0 items-center gap-2">
            {(["explore", "mine"] as const).map((tab) => (
              <div key={tab} role="presentation" data-active={scope === tab || undefined} className="home-chip glass">
                <button type="button" role="tab" aria-selected={scope === tab} onClick={() => setScope(tab)} className="inline-flex items-center whitespace-nowrap px-3 focus-visible:outline-2 focus-visible:outline-accent">
                  {tab === "mine" ? "Mis comunidades" : "Descubrir"}
                </button>
              </div>
            ))}
          </div>
          {!isPending && !error && !isCompleting && resultCount > 0 && <span className="shrink-0 text-[13px] tabular-nums text-[#8E8E93] max-[380px]:hidden">{resultCount} {resultCount === 1 ? "comunidad" : "comunidades"}</span>}
        </div>

        {error && communities.length === 0 ? (
          <section className="py-16 text-center">
            <p className="m-0 text-base font-semibold">No pudimos cargar las comunidades.</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => void load(directoryFilters).catch(() => undefined)}>Reintentar</Button>
          </section>
        ) : (
          <CommunityList
            key={scope}
            communities={results}
            isLoading={isPending || (isCompleting && results.length === 0)}
            empty={
              isSearching ? (
                <CommunitiesNoResults query={search.trim()} scope={scope} onSwitch={() => setScope(scope === "mine" ? "explore" : "mine")} />
              ) : (
                <CommunitiesEmptyState scope={scope} canCreate={canCreate} onExplore={() => setScope("explore")} />
              )
            }
          />
        )}

        {meta.hasMore && !isCompleting && (
          <div className="flex justify-center pt-5">
            <Button variant="secondary" onClick={loadMore} disabled={isLoading}>
              {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Ver más
            </Button>
          </div>
        )}
      </main>

      <GlassSheet
        open={showCreate && canCreate}
        onClose={() => setShowCreate(false)}
        title="Crear comunidad"
        subtitle="Vas a quedar como RRPP y primer integrante."
        footer={
          <>
            {creator.error && <p role="alert" className="m-0 text-center text-sm text-danger">{createCommunityErrorMessage(creator.error)}</p>}
            <Button type="submit" form="create-community-form" size="full" disabled={creator.isCreating}>{creator.isCreating && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}Crear comunidad</Button>
          </>
        }
      >
        <form id="create-community-form" onSubmit={submitCommunity} className="space-y-4 px-3 pt-1">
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
        </form>
      </GlassSheet>
    </div>
  );
}

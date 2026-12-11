import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const card = read("./AfterCard.tsx");
const cover = read("./AfterCover.tsx");
const bits = read("./AfterBits.tsx");
const section = read("./EventAftersSection.tsx");
const feed = read("./AftersFeed.tsx");
const types = read("../../types/afters.ts");
const menu = read("../ui/QuickActionMenu.tsx");
const gate = read("../../context/KycGateContext.tsx");
const sheet = read("../kyc/KycRequiredSheet.tsx");
const gateScreen = read("../kyc/KycGateScreen.tsx");
const newAfter = read("./NewAfterScreen.tsx");
const submitPage = read("../../app/events/submit/page.tsx");
const eventsPage = read("../../app/events/page.tsx");
const eventDetail = read("../../app/events/[id]/page.tsx");
const afterPage = read("../../app/afters/[id]/page.tsx");
const settings = read("../../app/settings/page.tsx");

test("AfterCard y AfterRow nunca muestran la dirección (los listados ni la reciben)", () => {
  for (const source of [card, cover, bits]) assert.doesNotMatch(source, /address/i);
  const summary = types.slice(types.indexOf("export interface AfterSummary"), types.indexOf("export interface AfterFollowedGoing"));
  assert.doesNotMatch(summary, /address/i, "AfterSummary no tiene campo de dirección");
  assert.match(card, /export function AfterCard/);
  assert.match(card, /export function AfterRow/);
});

test("el detalle solo muestra la dirección si el backend la mandó", () => {
  assert.match(afterPage, /after\.addressVisible && after\.address \?/);
  assert.match(afterPage, /La dirección exacta la ves cuando te aceptan/);
});

test("los botones de subir un after y mandar un evento pasan por requireKyc (no navegan directo)", () => {
  assert.match(section, /requireKyc\(\(\) => router\.push\(`\/afters\/new\?eventId=/);
  assert.doesNotMatch(section, /href=\{?[`"]\/afters\/new/);
  assert.match(feed, /requireKyc\(\(\) => router\.push\("\/events\/submit"\)\)/);
  assert.match(feed, /requireKyc\(\(\) => router\.push\("\/afters\/new"\)\)/);
  assert.match(eventsPage, /requireKyc\(\(\) => router\.push\("\/afters\/new"\)\)/);
  // En el menú +, los dos nuevos piden KYC; los de antes siguen.
  assert.match(menu, /href: "\/afters\/new", needsKyc: true, isNew: true/);
  assert.match(menu, /href: "\/events\/submit", needsKyc: true, isNew: true/);
  assert.match(menu, /href: "\/create\/post"/);
  assert.match(menu, /href: "\/communities"/);
  assert.match(menu, /if \(action\.needsKyc\) requireKyc\(\(\) => router\.push\(action\.href\)\)/);
  assert.doesNotMatch(menu, /<Link/);
});

test("sin verificación se abre la hoja; con kyc_required del backend también", () => {
  assert.match(gate, /else if \(decision === "verify"\) setIsOpen\(true\)/);
  assert.match(gate, /if \(!isKycRequiredError\(error\)\) return false;\s*setIsOpen\(true\)/);
  assert.match(sheet, /Verificá tu identidad/);
  assert.match(sheet, /Para subir afters, sumarte o armar una crew temporal y mandarnos eventos necesitás tener tu identidad verificada\./);
  assert.match(sheet, /Verificar ahora/);
  assert.match(sheet, /Ahora no/);
  assert.match(sheet, /kycHref\(/);
});

test("entrar por URL sin verificar muestra la hoja en lugar del formulario", () => {
  assert.match(gateScreen, /if \(user\.isKycVerified\) return <>\{children\}<\/>/);
  assert.match(gateScreen, /<KycRequiredSheet isOpen/);
  assert.match(newAfter, /<KycGateScreen[^>]*>\s*<AfterForm/);
  assert.match(submitPage, /<KycGateScreen[^>]*>\s*<EventSubmissionForm/);
});

test("eventos: filtro Afters y CTA, sin la franja de esta noche ni afters en la grilla", () => {
  assert.match(eventsPage, /aria-pressed=\{showAfters\}/);
  assert.doesNotMatch(eventsPage, /TonightAftersStrip|useTonightAfters/);
  assert.match(eventsPage, / showAfters \? \(\s*<AftersFilterResults/);
  // Solo el banner de arriba; la tarjeta "¿Organizás una fiesta? Sumala a root" del final de la lista se sacó.
  assert.equal(eventsPage.match(/<SubmitEventCta \/>/g)?.length, 1);
  assert.doesNotMatch(eventsPage, /hasMore && displayEvents\.length > 0 && <SubmitEventCta/);
  assert.doesNotMatch(feed, /Sumala a root/);
  const grid = eventsPage.slice(eventsPage.indexOf('key="grid"'), eventsPage.indexOf('key="grid"') + 600);
  assert.doesNotMatch(grid, /After/);
});

test("el detalle del evento usa event.afters (sin otro request) y suma el chip", () => {
  assert.match(eventDetail, /<EventAftersSection event=\{event\} afters=\{event\.afters\}/);
  assert.match(eventDetail, /href=\{`#\$\{AFTERS_ANCHOR\}`\}/);
  assert.doesNotMatch(eventDetail, /aftersApi/);
});

test("configuración tiene la fila de Mandanos tu evento", () => {
  assert.match(settings, /href="\/events\/submissions"/);
  assert.match(settings, /Mandanos tu evento/);
});

test("el detalle de un after se ve sin sesión; unirse pide sesión y KYC", () => {
  const goJoin = afterPage.slice(afterPage.indexOf("const goJoin"), afterPage.indexOf("const sendRequest"));
  assert.match(goJoin, /requireKyc\(\(\) => \{/, "pedir lugar o marcar Voy pasa por requireKyc (sin sesión: /login; sin KYC: la hoja)");
  assert.doesNotMatch(goJoin, /needSession/);
  assert.match(afterPage, /!user && after\.access !== "approval" \? "Iniciá sesión para ver la dirección"/);
  const hooks = read("../../hooks/useAfters.ts");
  assert.match(hooks, /useMutation\(aftersApi\.join, \{[^}]*onError: \(error\) => void handleKycError\(error\)/, "un kyc_required del backend abre la hoja");
});

test("el detalle distingue sesión (401), permiso (403 con el mensaje del back) y red o 5xx", () => {
  const kinds = afterPage.slice(afterPage.indexOf("function afterLoadErrorKind"), afterPage.indexOf("function mapsUrl"));
  assert.match(kinds, /status === 401\) return "session"/);
  assert.match(kinds, /status >= 400 && status < 500\) return "forbidden"/);
  assert.match(kinds, /return "network"/, "sin respuesta o 5xx: el aviso de conexión");
  assert.match(afterPage, /if \(loadErrorKind === "session"\) router\.replace\(loginHref\(\)\)/);
  assert.match(afterPage, /apiErrorMessage\(loadError, /, "el 403 muestra el mensaje del backend (por ejemplo underage)");
  const hooks = read("../../hooks/useAfters.ts");
  assert.match(hooks, /setLoadError\(error\)/);
});

test("los afters se listan por país y al mandar un evento se elige el país", () => {
  const hook = read("../../hooks/useAfters.ts");
  assert.match(hook, /fetchList\(\{ from, until, zone, country: country \?\? undefined, limit \}\)/);
  assert.match(hook, /if \(enabled && country\) void reload\(\)/, "sin saber el país no se pide");
  assert.match(hook, /const cacheKey = `\$\{country \?\? ""\}/, "la copia en memoria es por país");
  assert.match(read("../../services/afters.ts"), /country: params\.country/);
  const form = read("../events/EventSubmissionForm.tsx");
  assert.match(form, /¿En qué país es\?/);
  assert.match(form, /const country = chosenCountry \?\? currentCountry/);
  assert.match(form, /if \(!isValid \|\| !flyer \|\| !country\)/);
});

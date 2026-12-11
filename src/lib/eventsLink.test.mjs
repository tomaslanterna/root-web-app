import { test } from "node:test";
import assert from "node:assert/strict";
import { cityText, eventsLinkPath, linkDates, matchZone, parseEventsLink, pathForFilters, temporalRange } from "./eventsLink.ts";

// Viernes 11/12/2026 a las 22:30 (hora del teléfono): a esa hora toISOString ya es sábado en UTC.
const NOW = new Date(2026, 11, 11, 22, 30);
const parse = (search) => parseEventsLink(search, NOW);

test("sin filtros válidos no hay link: la pantalla abre como siempre", () => {
  for (const search of ["", "?", "?from=search", "?city=", "?when=yesterday", "?going=0", "?country=br", "?from=2026-13-01", "?when=2026-02-30", "?ciudad=montevideo&cuando=hoy&voy=1"]) {
    assert.equal(parse(search), null, search);
  }
});

test("ciudad, país, Voy y After, con mayúsculas y nombres completos", () => {
  const link = parse("?city=Punta%20del%20Este&going&afters=YES&country=Argentina");
  assert.equal(link.city, "punta-del-este");
  assert.equal(link.country, "AR");
  assert.equal(link.going, true);
  assert.equal(link.afters, true);
  assert.equal(parse("?city=C%C3%B3rdoba").city, "cordoba");
  assert.equal(parse("?city=x".padEnd(200, "x")).city.length, 60);
});

test("atajos de fecha con días del teléfono, también de noche", () => {
  assert.deepEqual(linkDates(parse("?when=today"), NOW), { preset: "all", startDate: "2026-12-11", endDate: "2026-12-11" });
  assert.deepEqual(linkDates(parse("?when=tomorrow"), NOW), { preset: "all", startDate: "2026-12-12", endDate: "2026-12-12" });
  assert.deepEqual(linkDates(parse("?when=weekend"), NOW), { preset: "weekend", startDate: "2026-12-11", endDate: "2026-12-13" });
  assert.deepEqual(linkDates(parse("?when=tonight"), NOW).startDate, "2026-12-11");
  assert.deepEqual(linkDates(parse("?when=week"), NOW), { preset: "week", startDate: "2026-12-11", endDate: "2026-12-18" });
  assert.deepEqual(linkDates(parse("?when=month"), NOW), { preset: "month", startDate: "2026-12-11", endDate: "2026-12-31" });
});

test("el finde de un domingo es el que está terminando", () => {
  assert.deepEqual(temporalRange("weekend", new Date(2026, 11, 13, 23, 0)), { startDate: "2026-12-11", endDate: "2026-12-13" });
  assert.deepEqual(temporalRange("weekend", new Date(2026, 11, 14, 10, 0)), { startDate: "2026-12-18", endDate: "2026-12-20" });
});

test("días exactos y rangos; los inválidos, al revés o vencidos se ignoran", () => {
  assert.deepEqual(linkDates(parse("?when=2026-12-31"), NOW), { preset: "all", startDate: "2026-12-31", endDate: "2026-12-31" });
  assert.deepEqual(linkDates(parse("?from=2026-12-24&to=2027-01-02"), NOW).endDate, "2027-01-02");
  assert.deepEqual(linkDates(parse("?from=2026-12-24&going=1"), NOW), { preset: "all", startDate: "2026-12-24", endDate: "" });
  assert.equal(parse("?from=2026-12-31&to=2026-12-24"), null);
  assert.equal(parse("?when=2026-11-30"), null);
  assert.equal(parse("?from=2026-11-01&to=2026-11-30"), null);
  // Un atajo gana sobre las fechas sueltas.
  assert.equal(parse("?when=weekend&from=2026-12-24").when, "weekend");
});

test("el link se arma siempre igual y se vuelve a leer igual", () => {
  const path = eventsLinkPath(parse("?country=UY&afters=1&going=true&when=weekend&city=Montevideo"));
  assert.equal(path, "/events?city=montevideo&when=weekend&going=1&afters=1&country=uy");
  assert.equal(eventsLinkPath(parse(path.slice(7))), path);
  assert.equal(eventsLinkPath(parse("?from=2026-12-24&to=2026-12-24")), "/events?when=2026-12-24");
});

test("link a lo que se ve, para volver después de ingresar", () => {
  const filters = { location: "Punta del Este", startDate: "2026-12-11", endDate: "2026-12-13", going: true, afters: false };
  assert.equal(pathForFilters(filters, "weekend", null), "/events?city=punta-del-este&when=weekend&going=1");
  assert.equal(pathForFilters({ ...filters, location: "" }, "all", "AR"), "/events?from=2026-12-11&to=2026-12-13&going=1&country=ar");
});

test("la ciudad se busca en las zonas del backend", () => {
  const uy = ["Punta del Este", "Montevideo", "Canelones", "Tacuarembó"];
  const ar = ["CABA y GBA", "Córdoba", "Neuquén y Alto Valle", "Santa Fe", "Santa Rosa"];
  assert.equal(matchZone("tacuarembo", uy), "Tacuarembó");
  assert.equal(matchZone("maldonado", uy), "Punta del Este");
  assert.equal(matchZone("buenos-aires", ar), "CABA y GBA");
  assert.equal(matchZone("caba", ar), "CABA y GBA");
  assert.equal(matchZone("neuquen", ar), "Neuquén y Alto Valle");
  assert.equal(matchZone("santa", ar), null, "dos zonas posibles: ninguna");
  assert.equal(matchZone("cordoba", uy), null);
  assert.equal(cityText("villa-del-parque"), "Villa del Parque");
  assert.equal(cityText("maldonado"), "Punta del Este");
});

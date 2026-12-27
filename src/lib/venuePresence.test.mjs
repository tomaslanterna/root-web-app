import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const exported = {};
const source = fs.readFileSync(new URL("./venuePresence.ts", import.meta.url), "utf8");
vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
  exports: exported,
  Math,
  Number,
  JSON,
});
const p = exported;

// Hangar 33 (aprox.) con geocerca de 300 m.
const venue = { latitude: -34.9011, longitude: -56.1645, geofenceRadiusMeters: 300 };
const now = 1_800_000_000_000;
// ~0,0045° de latitud ≈ 500 m.
const at = (metersNorth, accuracy = 20, ago = 0) => ({ lat: venue.latitude + metersNorth / 111_000, lng: venue.longitude, accuracy, at: now - ago });

test("una lectura que salta un poco o con mala precisión no te saca del lugar", () => {
  assert.equal(p.isClearlyOutside(at(0), venue), false);
  assert.equal(p.isClearlyOutside(at(400), venue), false); // 300 + 150 de margen
  assert.equal(p.isClearlyOutside(at(600, 200), venue), false); // lejos pero con 200 m de error
  assert.equal(p.isClearlyOutside(at(600, 20), venue), true);
  assert.equal(p.isClearlyOutside(at(600), { latitude: null, longitude: null }), false);
  assert.equal(p.isClearlyOutside(at(400), { ...venue, geofenceRadiusMeters: null }), false); // 300 por defecto
});

test("la salida se anota solo con una ubicación fresca claramente afuera", () => {
  const base = { atVenue: false, fix: at(600), fixIsFresh: true, event: venue };
  assert.equal(p.hasLeftVenue(base), true);
  assert.equal(p.hasLeftVenue({ ...base, fix: null, fixIsFresh: false }), false, "sin GPS no se sabe");
  assert.equal(p.hasLeftVenue({ ...base, fixIsFresh: false }), false, "una lectura vieja no alcanza");
  assert.equal(p.hasLeftVenue({ ...base, fix: at(600, 200) }), false, "lejos pero con 200 m de error");
  assert.equal(p.hasLeftVenue({ ...base, fix: at(400) }), false, "dentro del margen");
  assert.equal(p.hasLeftVenue({ ...base, atVenue: true }), false);
});

test("si el GPS falla se usa la última ubicación buena solo si es reciente", () => {
  const fresh = at(0);
  assert.deepEqual({ ...p.pickFix(fresh, at(0, 20, 60_000), now) }, { fix: fresh, fresh: true });
  const recent = at(0, 20, 5 * 60_000);
  assert.deepEqual({ ...p.pickFix(null, recent, now) }, { fix: recent, fresh: false });
  assert.equal(p.pickFix(null, at(0, 20, 11 * 60_000), now), null);
  assert.equal(p.pickFix(null, null, now), null);
});

test("confirmado hace poco en el lugar, se sigue en EN VIVO aunque esta vez el backend no lo confirme", () => {
  const memory = { eventId: "ev", at: now - 5 * 60_000, steps: 1200 };
  const base = { memory, eventId: "ev", now, event: venue };
  assert.equal(p.stillAtVenue({ ...base, fix: null, fixIsFresh: false }), true); // sin GPS
  assert.equal(p.stillAtVenue({ ...base, fix: at(350), fixIsFresh: true }), true); // lectura dudosa
  assert.equal(p.stillAtVenue({ ...base, fix: at(2000, 10, 9 * 60_000), fixIsFresh: false }), true); // vieja: no decide
});

test("se sale si una lectura fresca te pone claramente afuera, si pasó la gracia o si es otro evento", () => {
  const memory = { eventId: "ev", at: now - 5 * 60_000, steps: 0 };
  assert.equal(p.stillAtVenue({ memory, eventId: "ev", now, event: venue, fix: at(900), fixIsFresh: true }), false);
  assert.equal(p.stillAtVenue({ memory: { ...memory, at: now - 16 * 60_000 }, eventId: "ev", now, event: venue, fix: null, fixIsFresh: false }), false);
  assert.equal(p.stillAtVenue({ memory, eventId: "otro", now, event: venue, fix: null, fixIsFresh: false }), false);
  assert.equal(p.stillAtVenue({ memory: null, eventId: "ev", now, event: venue, fix: null, fixIsFresh: false }), false);
});

test("la memoria de la fiesta es de una sola cuenta: otra cuenta en el mismo teléfono no la hereda", () => {
  const store = new Map();
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const mod = {};
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports: mod,
    Math,
    Number,
    JSON,
    window: { localStorage },
  });
  mod.claimDanceMemory("A");
  mod.saveVenueMemory({ eventId: "ev", at: now, steps: 5000 });
  mod.saveDeparture({ eventId: "ev", leftAt: now, synced: true });
  mod.saveArrival({ eventId: "ev", arrivedAtMs: now, countingStartMs: now - 1000 });

  // La misma cuenta (por ejemplo, después de cerrar sesión y volver a entrar) conserva lo suyo.
  assert.equal(mod.claimDanceMemory("A"), false);
  assert.equal(mod.loadVenueMemory().steps, 5000);
  assert.equal(mod.loadDeparture().synced, true);

  // Otra cuenta: se borra todo antes de usarlo (antes B arrancaba con los 5000 pasos de A como base).
  assert.equal(mod.claimDanceMemory("B"), true);
  assert.equal(mod.loadVenueMemory(), null);
  assert.equal(mod.loadDeparture(), null);
  assert.equal(mod.loadArrival(), null);
  assert.equal(mod.claimDanceMemory("B"), false);

  // Memoria de una versión anterior sin dueño: se borra la primera vez.
  store.delete("root.dance.owner");
  mod.saveVenueMemory({ eventId: "ev", at: now, steps: 1 });
  assert.equal(mod.claimDanceMemory("B"), false);
  assert.equal(mod.loadVenueMemory(), null);
});

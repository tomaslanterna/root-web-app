import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { forgetRsvps, rememberRsvp, withKnownRsvps } from "./knownRsvps.ts";

beforeEach(forgetRsvps);

test("completa el Voy que la búsqueda no manda con lo que ya se conoce", () => {
  rememberRsvp("a", "going");
  const [a, b] = withKnownRsvps([{ id: "a" }, { id: "b" }]);
  assert.equal(a.userRsvp, "going");
  assert.equal(b.userRsvp, undefined, "de lo que no se sabe no se inventa nada");
});

test("si la respuesta trae el dato, manda la respuesta", () => {
  rememberRsvp("a", "not_going");
  assert.equal(withKnownRsvps([{ id: "a", userRsvp: "going" }])[0].userRsvp, "going");
});

test("quitar el Voy lo olvida y los eventos sin cambios conservan la referencia", () => {
  rememberRsvp("a", "going");
  rememberRsvp("a", null);
  const event = { id: "a" };
  assert.equal(withKnownRsvps([event])[0], event);
});

test("al cerrar sesión no queda nada de la cuenta anterior", () => {
  rememberRsvp("a", "going");
  forgetRsvps();
  assert.equal(withKnownRsvps([{ id: "a" }])[0].userRsvp, undefined);
});

import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { calls, cleanup, fireEvent, logins, openPage, pushes, screen, userEvent, waitFor } from "../../test/screen.mjs";

const backend = (call) => {
  if (call.url === "/v1/users/check-username") return { data: { available: call.params.username !== "ocupado" } };
  if (call.url !== "/v1/users/me") return { status: 404 };
  if (call.body.username === "ocupado") return { status: 409, data: { message: "Ese alias ya está en uso." } };
  if (call.body.username === "admin") return { status: 400, data: { message: "El alias tiene que tener entre 3 y 30 caracteres." } };
  return { data: { id: "1", ...call.body } };
};

// Como queda quien entra por primera vez con Google: alias armado por el backend, sin fecha, país ni términos.
const GOOGLE = { id: "1", name: "Ana Pérez", username: "ana.perez", role: "USER", isKycVerified: false };
const FIELDS = { name: "Ana Pérez", username: "anita", dob: "1999-05-17", country: "UY" };
let page;
const open = (user = GOOGLE) => { page = openPage("complete-profile/page.tsx", { backend, user }); };
const field = (name) => page.querySelector(`[name="${name}"]`);
const set = (name, value) => fireEvent.change(field(name), { target: { value } });
const submit = () => screen.getByRole("button", { name: /guardar y continuar/i });
const hint = () => page.querySelector("#complete-missing").textContent;
const aliasHelp = () => page.querySelector("#complete-alias-help").textContent;
const saved = () => calls.filter((call) => call.url === "/v1/users/me");
const forceSubmit = () => fireEvent.submit(page.querySelector("form"));

function fill({ skip, ...values } = {}) {
  for (const [name, value] of Object.entries({ ...FIELDS, ...values })) set(name, name === skip ? "" : value);
  if (skip !== "terms") fireEvent.click(field("acceptedTerms"));
}

afterEach(cleanup);

test("al abrir con Google no deja continuar y dice qué falta", () => {
  open();
  assert.equal(field("username").value, "ana.perez");
  assert.equal(submit().disabled, true);
  assert.equal(hint(), "Te falta: fecha de nacimiento, país y aceptar los términos.");
});

for (const [skip, label] of Object.entries({ name: "nombre y apellido", username: "alias", dob: "fecha de nacimiento", country: "país", terms: "aceptar los términos" })) {
  test(`si falta solo "${label}" no deja continuar, ni con Enter ni forzando el envío`, async () => {
    open();
    fill({ skip });
    assert.equal(submit().disabled, true);
    assert.equal(hint(), `Te falta: ${label}.`);

    await userEvent.type(field("documentId"), "{Enter}");
    await userEvent.click(submit());
    assert.equal(saved().length, 0);

    forceSubmit();
    assert.equal(saved().length, 0);
    assert.equal(screen.getAllByText(`Te falta: ${label}.`).length, 2, "también sale como error del formulario");
  });
}

test("solo espacios en el nombre o en el alias cuenta como vacío", () => {
  for (const name of ["name", "username"]) {
    open();
    fill({ [name]: "   " });
    assert.equal(submit().disabled, true, name);
    forceSubmit();
    assert.equal(saved().length, 0, name);
  }
});

test("con todo completo guarda y sigue; el documento es opcional", async () => {
  open();
  fill();
  assert.equal(hint(), "");
  assert.equal(submit().disabled, false);
  await userEvent.click(submit());
  await waitFor(() => assert.deepEqual(pushes, ["/events"]));
  assert.equal(saved().length, 1);
  const { body } = saved()[0];
  assert.equal(body.username, "anita");
  assert.equal(body.country, "UY");
  assert.equal(body.documentId, "");
  assert.equal(body.acceptedTerms, true);
  assert.equal(logins.length, 1);
});

test("a quien ya aceptó los términos no se los pide", () => {
  open({ ...GOOGLE, termsAcceptedAt: "2026-11-01" });
  assert.equal(field("acceptedTerms"), null);
  assert.equal(hint(), "Te falta: fecha de nacimiento y país.");
});

test("alias: no entran espacios al escribir, pegar, autocompletar ni con el doble espacio del celular", async () => {
  open();
  await userEvent.clear(field("username"));
  await userEvent.type(field("username"), " ju an  pe rez ");
  assert.equal(field("username").value, "juanperez");
  assert.equal(fireEvent.keyDown(field("username"), { key: " " }), false, "se frena la tecla");

  await userEvent.clear(field("username"));
  await userEvent.paste("  Juan\t Perez\n");
  assert.equal(field("username").value, "juanperez");

  set("username", "otro alias ");
  assert.equal(field("username").value, "otroalias");
  set("username", "otroalias. ");
  assert.equal(field("username").value, "otroalias");
});

test("un alias viejo con espacios aparece y se guarda sin espacios", async () => {
  open({ ...GOOGLE, username: "Ana Perez" });
  assert.equal(field("username").value, "anaperez");
  fill({ username: "anaperez" });
  await userEvent.click(submit());
  await waitFor(() => assert.equal(saved().length, 1));
  assert.equal(saved()[0].body.username, "anaperez");
});

test("alias con mal formato: lo explica y no guarda", async () => {
  for (const [alias, message] of [["ab", /al menos 3/], ["ñandú", /letras minúsculas sin acento/], ["juan.", /punto/]]) {
    open();
    fill({ username: alias });
    await userEvent.click(submit());
    assert.ok(screen.getByText(message), alias);
    assert.equal(saved().length, 0, alias);
  }
});

test("Validar sigue diciendo si el alias está libre o en uso", async () => {
  open();
  fill({ username: "ocupado" });
  await userEvent.click(screen.getByRole("button", { name: /validar/i }));
  await waitFor(() => assert.match(aliasHelp(), /ya está en uso/));
  assert.equal(submit().disabled, true);

  set("username", "libre");
  assert.equal(aliasHelp(), "");
  assert.equal(submit().disabled, false);
  await userEvent.click(screen.getByRole("button", { name: /validar/i }));
  await waitFor(() => assert.ok(screen.getByText(/alias disponible/i)));
});

test("si el backend rechaza el alias al guardar, se entiende por qué", async () => {
  open();
  fill({ username: "ocupado" });
  await userEvent.click(submit());
  await waitFor(() => assert.match(aliasHelp(), /ya está en uso/));
  assert.equal(submit().disabled, true);
  assert.deepEqual(pushes, []);

  open();
  fill({ username: "admin" });
  await userEvent.click(submit());
  await waitFor(() => assert.ok(screen.getByText(/entre 3 y 30 caracteres/)));
  assert.equal(screen.queryByText(/nombre y apellido\./), null);
});

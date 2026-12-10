import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { calls, cleanup, fireEvent, openPage, pushes, screen, userEvent, waitFor } from "../../test/screen.mjs";

const backend = (call) => {
  if (call.url === "/v1/auth/register") return { status: 201, data: { id: "1" } };
  if (call.url !== "/v1/users/check-username") return { status: 404 };
  const alias = call.params.username;
  if (alias === "falla") return { status: 500 };
  if (alias === "admin") return { data: { available: false, invalid: true } };
  return { data: { available: alias !== "ocupado" } };
};

const FIELDS = { email: "ana@ejemplo.com", name: "Ana Pérez", alias: "ana.perez", dob: "1999-05-17", country: "UY", password: "clave-segura", confirmPassword: "clave-segura" };
let page;
const open = (options) => { page = openPage("register/page.tsx", { backend, ...options }); };
const field = (name) => page.querySelector(`[name="${name}"]`);
const set = (name, value) => fireEvent.change(field(name), { target: { value } });
const submit = () => screen.getByRole("button", { name: /registrarse/i });
const validate = () => screen.getByRole("button", { name: /validar/i });
const hint = () => page.querySelector("#register-missing").textContent;
const aliasHelp = () => page.querySelector("#register-alias-help").textContent;
const registered = () => calls.filter((call) => call.url === "/v1/auth/register");
const checked = () => calls.filter((call) => call.url === "/v1/users/check-username").map((call) => call.params.username);
const forceSubmit = () => fireEvent.submit(page.querySelector("form"));

/** Completa todo, menos lo que se indique. */
async function fill({ skip, ...values } = {}) {
  for (const [name, value] of Object.entries({ ...FIELDS, ...values })) if (name !== skip) set(name, value);
  if (skip !== "terms") fireEvent.click(field("acceptedTerms"));
  if (skip !== "alias" && skip !== "validar") {
    fireEvent.click(validate());
    await waitFor(() => assert.ok(page.querySelector(".text-green-500")));
  }
}

afterEach(cleanup);

test("al abrir no deja registrarse y dice todo lo que falta", () => {
  open();
  assert.equal(submit().disabled, true);
  assert.equal(hint(), "Te falta: email, nombre y apellido, alias, fecha de nacimiento, país, contraseña, confirmar la contraseña y aceptar los términos.");
});

for (const [skip, label] of Object.entries({ email: "email", name: "nombre y apellido", alias: "alias", validar: "validar tu alias", dob: "fecha de nacimiento", country: "país", password: "contraseña", confirmPassword: "confirmar la contraseña", terms: "aceptar los términos" })) {
  test(`si falta solo "${label}" no deja continuar, ni con Enter ni forzando el envío`, async () => {
    open();
    await fill({ skip });
    assert.equal(submit().disabled, true);
    assert.equal(hint(), `Te falta: ${label}.`);

    await userEvent.type(field("email"), "{Enter}");
    await userEvent.click(submit());
    assert.equal(registered().length, 0);

    forceSubmit();
    assert.equal(registered().length, 0);
    assert.equal(screen.getAllByText(`Te falta: ${label}.`).length, 2, "también sale como error del formulario");
  });
}

for (const name of ["name", "password", "confirmPassword"]) {
  test(`solo espacios en "${name}" cuenta como vacío`, async () => {
    open();
    await fill({ [name]: "   " });
    assert.equal(submit().disabled, true);
    forceSubmit();
    assert.equal(registered().length, 0);
  });
}

test("con todo completo se registra; el documento es opcional", async () => {
  open();
  await fill();
  assert.equal(hint(), "");
  assert.equal(submit().disabled, false);
  await userEvent.click(submit());
  await waitFor(() => assert.deepEqual(pushes, ["/login"]));
  assert.equal(registered().length, 1);
  const { body } = registered()[0];
  assert.equal(body.username, "ana.perez");
  assert.equal(body.email, "ana@ejemplo.com");
  assert.equal(body.country, "UY");
  assert.equal(body.acceptedTerms, true);
  assert.equal("documentId" in body, false);
});

test("alias: la barra espaciadora no escribe nada", async () => {
  open();
  await userEvent.type(field("alias"), " ju an  pe rez ");
  assert.equal(field("alias").value, "juanperez");
  assert.equal(fireEvent.keyDown(field("alias"), { key: " " }), false, "se frena la tecla");
  assert.equal(fireEvent.keyDown(field("alias"), { key: "a" }), true, "las demás teclas no");
});

test("alias: pegar texto con espacios, tabs o espacios Unicode los saca", async () => {
  for (const pasted of ["  Juan Perez ", "juan\tperez\n", "juan perez", "juan　pe​rez"]) {
    open();
    await userEvent.click(field("alias"));
    await userEvent.paste(pasted);
    assert.equal(field("alias").value, "juanperez", JSON.stringify(pasted));
  }
});

test("alias: autocompletar y el doble espacio del teclado del celular", () => {
  open();
  set("alias", "Juan Perez ");
  assert.equal(field("alias").value, "juanperez");
  set("alias", "juanperez. ");
  assert.equal(field("alias").value, "juanperez", "el teclado cambia dos espacios por punto y espacio");
});

test("alias: un espacio en el medio no mueve el cursor al final", async () => {
  open();
  set("alias", "juanperez");
  field("alias").focus();
  field("alias").setSelectionRange(5, 5);
  fireEvent.change(field("alias"), { target: { value: "juan perez", selectionStart: 5, selectionEnd: 5 } });
  await new Promise((done) => requestAnimationFrame(done));
  assert.equal(field("alias").value, "juanperez");
  assert.equal(field("alias").selectionStart, 4);
});

test("alias: solo espacios queda vacío, no se puede validar ni enviar", async () => {
  open();
  await fill({ skip: "alias" });
  await userEvent.type(field("alias"), "     ");
  set("alias", "   ");
  assert.equal(field("alias").value, "");
  assert.equal(validate().disabled, true);
  assert.equal(submit().disabled, true);
  forceSubmit();
  assert.equal(calls.length, 0);
});

test("alias: sigue consultando si está libre, y lo que consulta no tiene espacios", async () => {
  open();
  await userEvent.type(field("alias"), "Juan Perez");
  await userEvent.click(validate());
  await waitFor(() => assert.ok(page.querySelector(".text-green-500")));
  assert.deepEqual(checked(), ["juanperez"]);
});

test("alias en uso, reservado o con error: avisa y no deja registrarse", async () => {
  for (const [alias, message] of [["ocupado", /ya está en uso/], ["admin", /no se puede usar/], ["falla", /No pudimos validar/]]) {
    open();
    await fill({ skip: "validar", alias });
    await userEvent.click(validate());
    await waitFor(() => assert.match(aliasHelp(), message));
    assert.equal(submit().disabled, true, alias);
    forceSubmit();
    assert.equal(registered().length, 0, alias);
  }
});

test("alias con mal formato: lo explica sin consultar al backend", async () => {
  for (const [alias, message] of [["ab", /al menos 3/], ["a".repeat(31), /máximo 30/], ["ñandú", /letras minúsculas sin acento/], ["juan-perez", /letras minúsculas sin acento/], ["juan.", /punto/]]) {
    open();
    set("alias", alias);
    await userEvent.click(validate());
    assert.match(aliasHelp(), message, alias);
    assert.deepEqual(checked(), []);
  }
});

test("si se cambia el alias ya validado hay que validarlo de nuevo", async () => {
  open();
  await fill();
  assert.equal(submit().disabled, false);
  await userEvent.type(field("alias"), "x");
  assert.equal(submit().disabled, true);
  assert.equal(hint(), "Te falta: validar tu alias.");
});

test("una respuesta que llega tarde no aprueba un alias distinto", async () => {
  let answer;
  open({ backend: (call) => (call.params?.username === "lento" ? new Promise((done) => { answer = () => done({ data: { available: true } }); }) : backend(call)) });
  await fill({ skip: "validar", alias: "lento" });
  await userEvent.click(validate());
  await waitFor(() => assert.ok(answer));
  await userEvent.type(field("alias"), "x");
  answer();
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(field("alias").value, "lentox");
  assert.equal(submit().disabled, true);
  assert.equal(page.querySelector(".text-green-500"), null);
});

test("contraseñas distintas o cortas, nombre sin apellido y menor de edad no se envían", async () => {
  const child = `${new Date().getFullYear() - 10}-01-01`;
  for (const [values, message] of [[{ confirmPassword: "otra-clave" }, /no coinciden/], [{ password: "corta", confirmPassword: "corta" }, /al menos 8/], [{ name: "Ana" }, /nombre y apellido/], [{ dob: child }, /mayor de 18/]]) {
    open();
    await fill(values);
    await userEvent.click(submit());
    assert.ok(screen.getByText(message));
    assert.equal(registered().length, 0);
  }
});

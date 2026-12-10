/**
 * Monta una pantalla real (con sus componentes, hooks y servicios) en un DOM simulado, para tests de `node --test`.
 * Se simula lo de afuera: el backend (nada sale a la red), el router, la sesión y los botones de Google y Apple.
 * Cada archivo de test corre en su propio proceso, así que este DOM no se comparte entre archivos.
 */
import fs from "node:fs";
import Module, { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import ts from "typescript";

const SRC = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);

// --- DOM: antes de cargar React, que al importarse mira si hay `window`.
const { window } = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/", pretendToBeVisual: true });
const FROM_DOM = ["navigator", "localStorage", "sessionStorage", "Event", "CustomEvent", "EventTarget", "FormData"];
for (const key of Object.getOwnPropertyNames(window)) {
  if (key in globalThis && !FROM_DOM.includes(key)) continue;
  Object.defineProperty(globalThis, key, { value: window[key], configurable: true, writable: true });
}
globalThis.window = window;

// --- Lo simulado.
export const calls = [];
export const pushes = [];
export const logins = [];
const session = { user: null, token: "token-de-prueba" };
let respond = () => ({ status: 404 });

const router = { push: (to) => pushes.push(to), replace: (to) => pushes.push(to), back() {}, prefetch() {} };
const React = require("react");
const nothing = () => null;
const STUBS = {
  "next/navigation": { useRouter: () => router, usePathname: () => "/" },
  "next/link": ({ href, children, ...props }) => React.createElement("a", { href, ...props }, children),
  "@/context/AuthContext": { useAuth: () => ({ ...session, login: (...args) => logins.push(args), isLoading: false }) },
  "@/components/auth/GoogleAuthButton": { GoogleAuthButton: nothing },
  "@/components/auth/AppleSignInButton": { AppleSignInButton: nothing },
  "@/components/ui/TopNav": { TopNav: nothing },
};

// --- TypeScript, JSX y el alias "@/" para los archivos del proyecto.
for (const extension of [".ts", ".tsx"]) {
  Module._extensions[extension] = (module, file) =>
    module._compile(
      ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      }).outputText,
      file,
    );
}
const load = Module._load;
Module._load = (request, ...rest) => (Object.hasOwn(STUBS, request) ? STUBS[request] : load(request, ...rest));
const resolve = Module._resolveFilename;
Module._resolveFilename = (request, ...rest) => resolve(request.startsWith("@/") ? path.join(SRC, request.slice(2)) : request, ...rest);

const { AxiosError } = require("axios");
const { api } = require("../lib/api.ts");
api.defaults.adapter = async (config) => {
  const call = { method: config.method, url: config.url, params: config.params, body: config.data ? JSON.parse(config.data) : undefined };
  calls.push(call);
  const { status = 200, data = {} } = await respond(call);
  const response = { status, data, statusText: "", headers: {}, config };
  if (status >= 400) throw new AxiosError(`status ${status}`, undefined, config, null, response);
  return response;
};

export const { cleanup, fireEvent, render, screen, waitFor, act } = require("@testing-library/react");
export const userEvent = require("@testing-library/user-event").default;

/** Abre una pantalla de `src/app`. `backend(call)` responde `{ status, data }`; `user` es la sesión. */
export function openPage(file, { backend = () => ({ status: 404 }), user = null } = {}) {
  cleanup();
  for (const list of [calls, pushes, logins]) list.length = 0;
  respond = backend;
  session.user = user;
  const { container } = render(React.createElement(require(path.join(SRC, "app", file)).default));
  return container;
}

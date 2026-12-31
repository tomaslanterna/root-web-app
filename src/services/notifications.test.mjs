import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import ts from "typescript";

function loadLib(name) {
  const exported = {};
  const source = fs.readFileSync(new URL(`../lib/${name}.ts`, import.meta.url), "utf8");
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: exported, JSON, Number, Boolean });
  return exported;
}
const pushRegistration = loadLib("pushRegistration");
const followRequestCount = loadLib("followRequestCount");

function runtime({ platform = "android", android, firebase = true, rootPush = true, configured = true, permission = "granted", put, remove, unregister, storage = new Map(), userId = "user-a", token = "abcdefghijklmnopqrstuvwxyz" } = {}) {
  const resolvedPlatform = android === false ? "web" : platform;
  const listeners = new Map(), calls = [], states = [], paths = [], gets = [], firebaseChecks = [];
  const push = {
    addListener: async (key, fn) => { listeners.set(key, fn); return { remove: async () => listeners.delete(key) }; },
    checkPermissions: async () => ({ receive: permission }),
    requestPermissions: async () => { calls.push(["permission"]); return { receive: "granted" }; },
    createChannel: async (channel) => calls.push(["channel", channel]),
    register: async () => { calls.push(["register"]); queueMicrotask(() => listeners.get("registration")?.({ value: token })); },
    unregister: async () => { calls.push(["unregister"]); await unregister?.(); },
    removeAllDeliveredNotifications: async () => calls.push(["clear"]),
  };
  const api = {
    get: async (...args) => { gets.push(args); return { data: { enabled: configured } }; },
    put: async (...args) => { calls.push(["put", ...args]); await put?.(); },
    delete: async (...args) => { calls.push(["delete", ...args]); await remove?.(); },
  };
  const exportsObject = {};
  const source = fs.readFileSync(new URL("./notifications.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(compiled, {
    exports: exportsObject,
    require: key => key === "@capacitor/core" ? {
      Capacitor: { isNativePlatform: () => resolvedPlatform !== "web", getPlatform: () => resolvedPlatform, isPluginAvailable: name => resolvedPlatform !== "web" && (name !== "RootPush" || rootPush) },
      // RootPush (android/.../push/RootPushPlugin.java): dice si Firebase arrancó en el build de Android.
      registerPlugin: () => ({ status: async () => { firebaseChecks.push(firebase); return { firebase }; } }),
    } : key === "@capacitor/push-notifications" ? { PushNotifications: push } : key === "@/lib/pushRegistration" ? pushRegistration : key === "@/lib/followRequestCount" ? followRequestCount : { api },
    crypto: webcrypto, Uint8Array, setTimeout, clearTimeout,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
  });
  const session = new exportsObject.AndroidPushSession(`jwt-${userId}`, userId, (state, error) => states.push([state, error]), path => paths.push(path));
  return { session, listeners, calls, states, paths, storage, gets, firebaseChecks, ...exportsObject };
}

test("Android opt-in requests permission, creates channel and registers JWT-bound installation", async () => {
  const r = runtime({ permission: "prompt" });
  await r.session.enable();
  const call = r.calls.find(call => call[0] === "put");
  assert.match(call[1], /^\/v1\/push\/devices\/[\da-f-]{36}$/);
  assert.equal(call[2].platform, "android");
  assert.equal(call[2].userId, undefined);
  assert.equal(call[3].headers.Authorization, "Bearer jwt-user-a");
  assert.equal(r.calls.filter(call => call[0] === "permission").length, 1);
  assert.equal(r.states.at(-1)[0], "enabled");
  assert.equal(r.storage.get("root_push_enabled_user-a"), "true");
  await r.session.dispose();
});

test("iOS opt-in requests permission, skips channels, and registers with platform ios", async () => {
  const r = runtime({ platform: "ios", permission: "prompt" });
  await r.session.enable();
  const call = r.calls.find(call => call[0] === "put");
  assert.match(call[1], /^\/v1\/push\/devices\/[\da-f-]{36}$/);
  assert.equal(call[2].platform, "ios");
  assert.equal(r.calls.filter(call => call[0] === "channel").length, 0);
  assert.equal(r.states.at(-1)[0], "enabled");
  assert.equal(r.storage.get("root_push_enabled_user-a"), "true");
  await r.session.dispose();
});

test("browser remains unsupported and never registers devices", async () => {
  const r = runtime({ android: false });
  assert.equal(r.supportsAndroidPush(), false);
  await r.session.enable();
  assert.equal(r.calls.length, 0);
  await r.session.dispose();
});

test("unconfigured backend is explained without prompting or claiming activation", async () => {
  const r = runtime({ configured: false, permission: "prompt" });
  await assert.rejects(r.session.enable(), /notificaciones/);
  assert.equal(r.states.at(-1)[0], "error");
  assert.equal(r.calls.length, 0);
  await r.session.dispose();
});

test("notification tap only opens validated chats addressed to this account", async () => {
  const r = runtime();
  await r.session.enable();
  const id = "48a09314-cedb-410b-a243-e45e688fb47e";
  const data = { type: "chat.message", chat_id: id, recipient_id: "user-a" };
  r.listeners.get("pushNotificationActionPerformed")({ notification: { data } });
  assert.deepEqual(r.paths, [`/chat/${id}`]);
  assert.equal(r.notificationChatPath({ ...data, chat_id: "javascript:alert(1)" }, "user-a"), null);
  assert.equal(r.notificationChatPath({ ...data, recipient_id: "user-b" }, "user-a"), null);
  assert.equal(r.notificationChatPath({ ...data, type: "other" }, "user-a"), null);
  await r.session.dispose();
});

test("birthday notification tap opens the signed-in user's own profile", async () => {
  const r = runtime({ platform: "ios" });
  await r.session.enable();
  const data = { type: "user.birthday", username: "pocho", recipient_id: "user-a", notification_id: "48a09314-cedb-410b-a243-e45e688fb47e" };
  r.listeners.get("pushNotificationActionPerformed")({ notification: { data } });
  assert.deepEqual(r.paths, ["/profile"]);
  assert.equal(r.notificationPath(data, "user-a"), "/profile");
  assert.equal(r.notificationPath({ ...data, recipient_id: "user-b" }, "user-a"), null);
  assert.equal(r.notificationPath({ ...data, type: "user.unknown" }, "user-a"), null);
  assert.equal(r.notificationChatPath(data, "user-a"), null);
  // Solicitudes de crews temporales: abren la crew; un crew_id inválido no navega.
  const crewId = "6f1c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f";
  for (const type of ["crew.join_request", "crew.join_request.accepted", "crew.join_request.rejected"]) {
    assert.equal(r.notificationPath({ type, crew_id: crewId, recipient_id: "user-a" }, "user-a"), `/crews/${crewId}`);
  }
  assert.equal(r.notificationPath({ type: "crew.join_request", crew_id: "../admin", recipient_id: "user-a" }, "user-a"), null);
  assert.equal(r.notificationPath({ type: "crew.join_request", crew_id: crewId, recipient_id: "user-b" }, "user-a"), null);
  // "Te está buscando": la pantalla de búsqueda apuntando a quien busca; ids inválidos no navegan.
  const seekerId = "0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";
  assert.equal(r.notificationPath({ type: "crew.finder_ping", crew_id: crewId, user_id: seekerId, recipient_id: "user-a" }, "user-a"), `/crews/${crewId}/find?u=${seekerId}`);
  assert.equal(r.notificationPath({ type: "crew.finder_ping", crew_id: crewId, user_id: "x&u=1", recipient_id: "user-a" }, "user-a"), `/crews/${crewId}/find`);
  assert.equal(r.notificationPath({ type: "crew.finder_ping", crew_id: "../admin", user_id: seekerId, recipient_id: "user-a" }, "user-a"), null);
  // Afters: abren el detalle (con after_id o id); un id inválido no navega. Envíos de eventos: Mis envíos.
  const afterId = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
  for (const type of ["after.join_request", "after.join_request.accepted", "after.join_request.rejected", "after.notice"]) {
    assert.equal(r.notificationPath({ type, after_id: afterId, recipient_id: "user-a" }, "user-a"), `/afters/${afterId}`);
    assert.equal(r.notificationPath({ type, id: afterId, recipient_id: "user-a" }, "user-a"), `/afters/${afterId}`);
  }
  assert.equal(r.notificationPath({ type: "after.notice", after_id: "../../admin", recipient_id: "user-a" }, "user-a"), null);
  // data.url del backend solo se usa si es exactamente /afters/<uuid>; si no, se arma desde after_id.
  assert.equal(r.notificationPath({ type: "after.notice", url: `/afters/${afterId}`, recipient_id: "user-a" }, "user-a"), `/afters/${afterId}`);
  assert.equal(r.notificationPath({ type: "after.notice", url: "//evil.com/afters", after_id: afterId, recipient_id: "user-a" }, "user-a"), `/afters/${afterId}`);
  assert.equal(r.notificationPath({ type: "after.notice", url: "https://evil.com", recipient_id: "user-a" }, "user-a"), null);
  assert.equal(r.notificationPath({ type: "after.notice", after_id: afterId, recipient_id: "user-b" }, "user-a"), null);
  for (const type of ["event_submission.published", "event_submission.rejected"]) {
    assert.equal(r.notificationPath({ type, id: afterId, submission_id: afterId, url: "/events/submissions", recipient_id: "user-a" }, "user-a"), "/events/submissions");
  }
  await r.session.dispose();
});

test("generic notification deep links are type-scoped and recipient-bound", async () => {
  const r = runtime({ platform: "ios" });
  const eventId = "48a09314-cedb-410b-a243-e45e688fb47e";
  assert.equal(r.notificationPath({ type: "event.today", event_id: eventId, recipient_id: "user-a" }, "user-a"), `/events/${eventId}?origin=%2Fnotifications`);
  assert.equal(r.notificationPath({ type: "social.follow", username: "pocho", recipient_id: "user-a" }, "user-a"), "/profile/pocho?from=notifications");
  // Solicitudes de seguimiento: la lista para responder; aceptada, el perfil de quien aceptó.
  assert.equal(r.notificationPath({ type: "social.follow_request", username: "pocho", recipient_id: "user-a" }, "user-a"), "/settings/follow-requests");
  assert.equal(r.notificationPath({ type: "social.follow_request", recipient_id: "user-b" }, "user-a"), null);
  assert.equal(r.notificationPath({ type: "social.follow_accepted", username: "pocho", recipient_id: "user-a" }, "user-a"), "/profile/pocho?from=notifications");
  assert.equal(r.notificationPath({ type: "social.follow_accepted", username: "../settings", recipient_id: "user-a" }, "user-a"), null);
  assert.equal(r.notificationPath({ type: "event.today", event_id: eventId, recipient_id: "user-b" }, "user-a"), null);
  assert.equal(r.notificationPath({ type: "event.steps_ready", event_id: eventId, recipient_id: "user-a" }, "user-a"), "/dance-ranker");
  assert.equal(r.notificationPath({ type: "event.today", event_id: "../settings", recipient_id: "user-a" }, "user-a"), null);
  // Match de crew: abre el chat del squad, pero no cuenta como chat directo.
  assert.equal(r.notificationPath({ type: "crew.match", squad_id: eventId, recipient_id: "user-a" }, "user-a"), `/chat/squad/${eventId}`);
  assert.equal(r.notificationChatPath({ type: "crew.match", squad_id: eventId, recipient_id: "user-a" }, "user-a"), null);
  assert.equal(r.notificationPath({ type: "kyc.status", recipient_id: "user-a" }, "user-a"), "/settings");
  // Transferencias: la transferencia; volver a conectar Mercado Pago, la pantalla de cobros.
  assert.equal(r.notificationPath({ type: "transfer.paid", transfer_id: eventId, recipient_id: "user-a" }, "user-a"), `/transfers/${eventId}`);
  assert.equal(r.notificationPath({ type: "transfer.paid", transfer_id: "../settings", recipient_id: "user-a" }, "user-a"), null);
  assert.equal(r.notificationPath({ type: "payments.reconnect", recipient_id: "user-a" }, "user-a"), "/settings/payments");
  assert.equal(r.notificationPath({ type: "payments.reconnect", recipient_id: "user-b" }, "user-a"), null);
  await r.session.dispose();
});

test("logout waits for in-flight registration and then revokes with the original JWT", async () => {
  let finishPut;
  const gate = new Promise(resolve => { finishPut = resolve; });
  const r = runtime({ put: () => gate });
  const enable = r.session.enable().catch(() => undefined);
  while (!r.calls.some(call => call[0] === "put")) await new Promise(resolve => setImmediate(resolve));
  const revoke = r.revokePushForLogout();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(r.calls.some(call => call[0] === "delete"), false);
  finishPut();
  await Promise.all([enable, revoke]);
  const call = r.calls.find(call => call[0] === "delete");
  assert.equal(call[2].headers.Authorization, "Bearer jwt-user-a");
  assert.equal(r.listeners.size, 0);
  assert.equal(r.states.some(state => state[0] === "enabled"), false);
});

test("failed server revocation falls back to invalidating the native FCM token", async () => {
  const r = runtime({ remove: () => { throw new Error("offline"); } });
  await r.session.enable();
  await r.revokePushForLogout();
  assert.ok(r.calls.some(call => call[0] === "unregister"));
});

test("if neither revocation works, logout fails safely and can be retried", async () => {
  let offline = true;
  const fail = () => { if (offline) throw new Error("offline"); };
  const r = runtime({ remove: fail, unregister: fail });
  await r.session.enable();
  await assert.rejects(r.revokePushForLogout(), /internet/);
  offline = false;
  await r.revokePushForLogout();
  assert.equal(r.calls.filter(call => call[0] === "delete").length, 2);
});

test("token rotation uses the same installation and disabling revokes it", async () => {
  const r = runtime();
  await r.session.enable();
  r.listeners.get("registration")({ value: "rotated-abcdefghijklmnopqrstuvwxyz" });
  await new Promise(resolve => setImmediate(resolve));
  const registrations = r.calls.filter(call => call[0] === "put");
  assert.equal(registrations.length, 2);
  assert.equal(registrations[0][1], registrations[1][1]);
  await r.session.disable();
  assert.equal(r.storage.get("root_push_enabled_user-a"), undefined);
  assert.equal(r.states.at(-1)[0], "off");
  await r.session.dispose();
});

test("unauthenticated startup clears native push without repeated revocation after logout", async () => {
  const r = runtime();
  await r.session.enable();
  await r.session.dispose();
  await r.clearUnownedNativePush();
  assert.equal(r.storage.get("root_push_native_registered"), undefined);
  assert.equal(r.calls.filter(call => call[0] === "unregister").length, 1);
  await r.clearUnownedNativePush();
  assert.equal(r.calls.filter(call => call[0] === "unregister").length, 1);
});

test("Android build without Firebase explains instead of calling register, which would crash the app", async () => {
  for (const options of [{ firebase: false }, { rootPush: false }]) {
    const r = runtime({ ...options, permission: "prompt" });
    await assert.rejects(r.session.enable(), /todavía no están disponibles/);
    assert.equal(r.states.at(-1)[0], "error");
    // Ni permiso, ni canal, ni register, ni GET /v1/push/status.
    assert.deepEqual(r.calls, []);
    assert.equal(r.gets.length, 0);
    await r.session.dispose();
  }
});

test("Android without Firebase never calls unregister on disable, logout or unauthenticated startup", async () => {
  const storage = new Map([["root_push_installation", "48a09314-cedb-410b-a243-e45e688fb47e"], ["root_push_native_registered", "true"]]);
  const r = runtime({ firebase: false, storage, remove: () => { throw new Error("offline"); } });
  await r.session.disable().catch(() => undefined);
  // Sin Firebase nunca hubo token FCM: el logout no falla aunque el DELETE no llegue.
  await r.revokePushForLogout();
  await r.clearUnownedNativePush();
  assert.equal(r.calls.filter(call => call[0] === "unregister").length, 0);
});

test("iOS and Android with Firebase register as before; iOS never asks RootPush", async () => {
  const android = runtime();
  await android.session.enable();
  assert.ok(android.calls.some(call => call[0] === "register"));
  await android.session.dispose();
  const ios = runtime({ platform: "ios", firebase: false });
  await ios.session.enable();
  assert.ok(ios.calls.some(call => call[0] === "register"));
  assert.equal(ios.firebaseChecks.length, 0);
  await ios.session.dispose();
});

const puts = r => r.calls.filter(call => call[0] === "put").length;

test("cold start with the same token and account skips status GET and device PUT", async () => {
  const storage = new Map();
  const first = runtime({ storage });
  await first.session.enable();
  assert.equal(puts(first), 1);
  assert.equal(first.gets.length, 1);
  await first.session.dispose();
  // Otro arranque en frío: misma instalación, mismo token, misma cuenta.
  const second = runtime({ storage });
  await second.session.resume();
  assert.equal(puts(second), 0);
  assert.equal(second.gets.length, 0);
  assert.equal(second.states.at(-1)[0], "enabled");
  // Y un `online` (vuelve a llamar a resume) tampoco le pega al backend.
  await second.session.resume();
  assert.equal(puts(second), 0);
  assert.equal(second.gets.length, 0);
  await second.session.dispose();
});

test("a new token or another account registers again", async () => {
  const storage = new Map();
  const first = runtime({ storage });
  await first.session.enable();
  await first.session.dispose();
  const rotated = runtime({ storage, token: "rotated-abcdefghijklmnopqrstuvwxyz" });
  await rotated.session.resume();
  assert.equal(puts(rotated), 1);
  await rotated.session.dispose();
  storage.set("root_push_enabled_user-b", "true");
  const other = runtime({ storage, userId: "user-b", token: "rotated-abcdefghijklmnopqrstuvwxyz" });
  await other.session.resume();
  assert.equal(puts(other), 1);
  assert.equal(other.gets.length, 1);
  await other.session.dispose();
});

test("explicit opt-in always reaches the backend even with a fresh cache", async () => {
  const storage = new Map();
  const first = runtime({ storage });
  await first.session.enable();
  await first.session.dispose();
  const second = runtime({ storage });
  await second.session.enable();
  assert.equal(puts(second), 1);
  assert.equal(second.gets.length, 1);
  await second.session.dispose();
});

test("logout and disable forget the cache so the next registration goes to the backend", async () => {
  const storage = new Map();
  const first = runtime({ storage });
  await first.session.enable();
  await first.revokePushForLogout();
  assert.equal(storage.has("root_push_registration"), false);
  assert.equal(storage.has("root_push_status"), false);
  const again = runtime({ storage });
  await again.session.enable();
  await again.session.disable();
  assert.equal(storage.has("root_push_registration"), false);
  await again.session.dispose();
  storage.set("root_push_registration", "{}");
  storage.set("root_push_status", "{}");
  await again.clearUnownedNativePush();
  assert.equal(storage.has("root_push_registration"), false);
  assert.equal(storage.has("root_push_status"), false);
});

test("unconfigured status is not cached", async () => {
  const storage = new Map();
  const r = runtime({ storage, configured: false });
  await assert.rejects(r.session.enable(), /notificaciones/);
  assert.equal(storage.has("root_push_status"), false);
  await r.session.dispose();
});

test("re-registration decision: token, account, installation and 24 h", () => {
  const { shouldRegisterPushDevice, isPushStatusFresh, parsePushRegistration, parsePushStatus, PUSH_CACHE_TTL_MS } = pushRegistration;
  const now = 1_800_000_000_000;
  const record = { userId: "u1", installationId: "i1", token: "t1", at: now - 1000 };
  const same = { userId: "u1", installationId: "i1", token: "t1" };
  assert.equal(shouldRegisterPushDevice(null, same, now), true);
  assert.equal(shouldRegisterPushDevice(record, same, now), false);
  assert.equal(shouldRegisterPushDevice(record, { ...same, token: "t2" }, now), true);
  assert.equal(shouldRegisterPushDevice(record, { ...same, userId: "u2" }, now), true);
  assert.equal(shouldRegisterPushDevice(record, { ...same, installationId: "i2" }, now), true);
  assert.equal(shouldRegisterPushDevice({ ...record, at: now - PUSH_CACHE_TTL_MS }, same, now), true);
  assert.equal(shouldRegisterPushDevice({ ...record, at: now - PUSH_CACHE_TTL_MS + 1 }, same, now), false);
  // Un reloj que vuelve para atrás no deja el caché vigente para siempre.
  assert.equal(shouldRegisterPushDevice({ ...record, at: now + 60_000 }, same, now), true);
  assert.equal(isPushStatusFresh({ userId: "u1", at: now - 1000 }, "u1", now), true);
  assert.equal(isPushStatusFresh({ userId: "u1", at: now - 1000 }, "u2", now), false);
  assert.equal(isPushStatusFresh({ userId: "u1", at: now - PUSH_CACHE_TTL_MS }, "u1", now), false);
  assert.equal(isPushStatusFresh(null, "u1", now), false);
  assert.equal(parsePushRegistration("no es json"), null);
  assert.equal(parsePushRegistration(JSON.stringify({ userId: "u1", token: "t1", at: 1 })), null);
  assert.deepEqual({ ...parsePushRegistration(JSON.stringify(record)) }, record);
  assert.equal(parsePushStatus(JSON.stringify({ userId: "u1", at: "ayer" })), null);
});

test("pending follow request count comes from the notifications summary and tolerates an old backend", async () => {
  const counts = [{ data: [], total: 0, unreadCount: 0, pendingFollowRequests: 4 }, { data: [], total: 0, unreadCount: 0 }];
  const gets = [];
  const exported = {};
  const source = fs.readFileSync(new URL("./notifications.ts", import.meta.url), "utf8");
  const api = { get: async (...args) => { gets.push(args); return { data: counts.shift() }; } };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports: exported,
    require: key => key === "@capacitor/core" ? { Capacitor: { isNativePlatform: () => false, getPlatform: () => "web", isPluginAvailable: () => false }, registerPlugin: () => ({}) } : key === "@capacitor/push-notifications" ? { PushNotifications: {} } : key === "@/lib/pushRegistration" ? pushRegistration : key === "@/lib/followRequestCount" ? followRequestCount : { api },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, crypto: webcrypto, Promise, Error, JSON, Date, Number, Array, Uint8Array, setTimeout, clearTimeout, queueMicrotask,
  });
  assert.equal(await exported.getPendingFollowRequestCount(), 4);
  assert.equal(JSON.stringify(gets[0]), JSON.stringify(["/v1/notifications", { params: { offset: 0, limit: 1 } }]));
  assert.equal(await exported.getPendingFollowRequestCount(), null);
});

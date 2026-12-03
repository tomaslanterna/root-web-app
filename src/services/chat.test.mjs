import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function loadBackoff(random) {
  const exported = {};
  const source = fs.readFileSync(new URL("../lib/backoff.ts", import.meta.url), "utf8");
  const math = random ? Object.assign(Object.create(Math), { random }) : Math;
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: exported, Math: math });
  return exported;
}

function runtime({ random } = {}) {
  const backoff = loadBackoff(random);
  const instances = [], timers = new Map(), delays = new Map(), listeners = new Map();
  let timerId = 0;
  class Socket {
    static OPEN = 1;
    static CONNECTING = 0;
    readyState = 0;
    frames = [];
    constructor(url) { this.url = String(url); instances.push(this); }
    send(frame) { this.frames.push(JSON.parse(frame)); }
    close(code = 1000) { this.readyState = 3; this.onclose?.({ code }); }
    open() { this.readyState = 1; this.onopen?.(); }
    event(event) { this.onmessage?.({ data: JSON.stringify(event) }); }
  }
  const exportsObject = {};
  const source = fs.readFileSync(new URL("./chat.ts", import.meta.url), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(compiled, {
    exports: exportsObject, URL, WebSocket: Socket,
    require: (key) => key === "@/lib/backoff" ? backoff : ({ api: { defaults: { baseURL: "https://backend.example.com" } } }),
    window: { location: { origin: "https://root.example.com" }, addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: (key) => listeners.delete(key) },
    setTimeout: (fn, delay) => { timers.set(++timerId, fn); delays.set(timerId, delay); return timerId; }, clearTimeout: (id) => timers.delete(id),
  });
  return { connect: exportsObject.connectChatSocket, instances, timers, delays, listeners, exports: exportsObject };
}

test("squad chat creation is forwarded over the shared authenticated socket", () => {
  const { connect, instances, listeners } = runtime();
  const events = [], states = [];
  const stop = connect("test-jwt", (event) => events.push(event), (state) => states.push(state), () => assert.fail("unexpected expiry"));
  const socket = instances[0];
  assert.equal(socket.url, "wss://backend.example.com/v1/chats/ws");
  assert.ok(!socket.url.includes("test-jwt"));
  socket.open();
  assert.equal(socket.frames[0].type, "authenticate");
  assert.equal(socket.frames[0].token, "test-jwt");
  socket.event({ type: "ready" });
  socket.event({ type: "chat.created", chat_id: "real-squad-chat" });
  assert.equal(events[1].chat_id, "real-squad-chat");
  assert.deepEqual(states, ["connecting", "connected"]);
  stop();
  assert.equal(socket.readyState, 3);
  assert.equal(listeners.size, 0);
});

test("reconnect emits ready for history recovery; cleanup cancels retries", () => {
  const { connect, instances, timers } = runtime();
  const events = [];
  const stop = connect("test-jwt", (event) => events.push(event.type), () => {}, () => {});
  instances[0].open();
  instances[0].event({ type: "ready" });
  instances[0].close(1006);
  assert.equal(timers.size, 1);
  const [id, retry] = [...timers][0]; timers.delete(id); retry();
  assert.equal(instances.length, 2);
  instances[1].open(); instances[1].event({ type: "ready" });
  assert.deepEqual(events, ["ready", "ready"]);
  instances[1].close(1006);
  stop();
  assert.equal(timers.size, 0);
});

test("expired auth logs out without reconnecting", () => {
  const { connect, instances, timers } = runtime();
  let expired = 0;
  const stop = connect("test-jwt", () => {}, () => {}, () => expired++);
  instances[0].close(4401);
  assert.equal(expired, 1);
  assert.equal(timers.size, 0);
  stop();
});

const pending = (timers, delays) => [...timers.keys()].map((id) => ({ id, delay: delays.get(id), run: timers.get(id) }));
function fire(timers, delays, predicate) {
  const timer = pending(timers, delays).find(predicate);
  assert.ok(timer, "expected a pending timer");
  timers.delete(timer.id);
  timer.run();
  return timer;
}

test("first ready is cold; later readies are marked as reconnect", () => {
  const { connect, instances, timers, delays } = runtime();
  const events = [];
  const stop = connect("test-jwt", (event) => events.push(event), () => {}, () => {});
  instances[0].open(); instances[0].event({ type: "ready" });
  instances[0].close(1006);
  fire(timers, delays, ({ delay }) => delay < 30_000);
  instances[1].open(); instances[1].event({ type: "ready" });
  assert.deepEqual(events.map((event) => [event.type, event.reconnect]), [["ready", false], ["ready", true]]);
  stop();
});

test("reconnect delays use full jitter within the backoff window and never below 500 ms", () => {
  const { connect, instances, timers, delays } = runtime();
  const stop = connect("test-jwt", () => {}, () => {}, () => {});
  const observed = [];
  for (let attempt = 0; attempt < 8; attempt++) {
    instances.at(-1).close(1006);
    const retry = fire(timers, delays, () => true);
    observed.push(retry.delay);
  }
  observed.forEach((delay, attempt) => {
    assert.ok(delay >= 500, `attempt ${attempt}: ${delay}`);
    assert.ok(delay < Math.min(30_000, 1000 * 2 ** attempt) || delay === 500, `attempt ${attempt}: ${delay}`);
  });
  stop();
});

test("attempts only reset after the connection stays up for 30 s after ready", () => {
  // Azar al tope para ver el techo de la ventana de cada intento.
  const { connect, instances, timers, delays, exports } = runtime({ random: () => 0.999999 });
  const stop = connect("test-jwt", () => {}, () => {}, () => {});
  // Varios cortes seguidos: la ventana crece.
  for (let i = 0; i < 6; i++) { instances.at(-1).close(1006); fire(timers, delays, () => true); }
  // Conecta y se cae antes de los 30 s: no vuelve a la ventana de 1 s.
  instances.at(-1).open(); instances.at(-1).event({ type: "ready" });
  const stable = pending(timers, delays).find(({ delay }) => delay === exports.WS_STABLE_RESET_MS);
  assert.ok(stable, "stable timer scheduled after ready");
  instances.at(-1).close(1006);
  assert.equal(timers.has(stable.id), false, "stable timer cancelled on close");
  assert.equal(pending(timers, delays)[0].delay, 29_999, "still in the 30 s window");
  // Con la conexión estable 30 s, la próxima espera vuelve a la ventana inicial (< 1 s).
  fire(timers, delays, () => true);
  instances.at(-1).open(); instances.at(-1).event({ type: "ready" });
  fire(timers, delays, ({ delay }) => delay === exports.WS_STABLE_RESET_MS);
  instances.at(-1).close(1006);
  const [retry] = pending(timers, delays);
  assert.equal(retry.delay, 999, "back to the 1 s window");
  stop();
  assert.equal(timers.size, 0);
});

test("going back online reconnects with 0-3 s of jitter, not immediately", () => {
  const { connect, instances, timers, delays, listeners } = runtime();
  const stop = connect("test-jwt", () => {}, () => {}, () => {});
  instances[0].close(1006);
  assert.equal(timers.size, 1);
  listeners.get("online")();
  assert.equal(instances.length, 1, "online does not open synchronously");
  const [retry] = pending(timers, delays);
  assert.equal(timers.size, 1, "the backoff retry is replaced, not duplicated");
  assert.ok(retry.delay >= 0 && retry.delay < 3000, `online jitter: ${retry.delay}`);
  fire(timers, delays, () => true);
  assert.equal(instances.length, 2);
  stop();
});

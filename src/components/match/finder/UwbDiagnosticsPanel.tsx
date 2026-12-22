"use client";

import { useEffect, useState } from "react";
import type { UwbDiagnostics } from "@/lib/crewFinder";
import {
  getFinderBackgroundDiagnostics,
  resetFinderBackgroundDiagnostics,
  type FinderBackgroundDiagnostics,
} from "@/lib/rootFinder";

/**
 * Para las pruebas: en qué paso está la conexión UWB con este amigo. Oculto: aparece tocando 5 veces el nombre arriba
 * de Localizar; Mathi pidió sacarlo de la vista (dic 2026), pero sin él no se puede saber por qué no conecta.
 */
export function UwbDiagnosticsPanel({ diagnostics: d, blocker }: { diagnostics: UwbDiagnostics; blocker: string | null }) {
  const rows: [string, string][] = [
    ["Este iPhone", d.supported ? `UWB sí · dirección ${d.direction ? "sí" : d.cameraAssistance ? "con cámara" : "no"}` : "sin UWB"],
    ["Permiso cercanos", d.permissionDenied ? "negado" : "ok"],
    [
      "Bluetooth",
      d.bluetooth === "on"
        ? "prendido"
        : d.bluetooth === "off"
          ? "apagado"
          : d.bluetooth === "prompt"
            ? "sin permiso para saberlo"
            : d.bluetooth === "denied"
              ? "permiso negado (no se sabe)"
              : "? (build sin el dato)",
    ],
    ["Amigo con la pantalla abierta", d.friendLive ? "sí" : "no"],
    ["Mi token enviado", d.myTokenSent ? "sí" : "no"],
    ["Token del amigo", d.friendToken ? "sí" : "no"],
    ["Sesión", d.started ? d.nativeState ?? "corriendo" : "sin arrancar"],
    ["Última lectura", d.lastReadingMs === null ? "nunca" : `hace ${(d.lastReadingMs / 1000).toFixed(1)} s`],
    ["Dirección", d.hasDirection ? "sí" : d.convergence?.length ? `no (${d.convergence.join(", ")})` : "no"],
  ];
  if (d.cameraAssistance && !d.direction) {
    const permission = d.cameraPermission === "granted" ? "permiso ok" : d.cameraPermission === "denied" ? "sin permiso" : d.cameraPermission === "prompt" ? "sin preguntar" : "permiso ?";
    // Desde el 18/12 arranca con la sesión hacia quien buscás y no se saca ("+ cámara" en Eventos); tras una falla, la
    // siguiente va sin ella hasta que UWB mida.
    rows.push(["Cámara", `${d.cameraDisabled ? "desactivada (falló dos veces)" : "con la sesión hacia quien buscás"} · ${permission}`]);
  }
  if (d.edm) {
    const edm = {
      unsupported: "no (alguno de los dos no la tiene)",
      trying: "activa, esperando la primera lectura",
      works: "activa",
      paused: "probando sin ella (no midió en 10 s)",
      broken: "apagada (con ella no medía)",
    }[d.edm];
    rows.push(["Distancia extendida", edm]);
  }
  if (d.hasDirection || d.gyroArrow) {
    const source = d.azimuthSource === "horizontalAngle" ? "ángulo horizontal (cámara)" : d.azimuthSource === "direction" ? "vector 3D" : "?";
    rows.push([
      "Flecha",
      `${d.gyroArrow ? "con giroscopio" : "última lectura (build sin giroscopio)"} · ${source}${d.azimuthFlipped ? " · signo invertido" : ""}`,
    ]);
  }
  if (d.nearby) {
    const reasons: Record<string, string> = {
      permission: "sin permiso de Bluetooth",
      unsupported: "este teléfono no tiene UWB",
      keys: "el backend no mandó claves",
      unavailable: "build sin Bluetooth directo",
    };
    const nearby = {
      token: "su token llegó por Bluetooth",
      seen: "cerca, con root abierto",
      on: "buscando",
      off: `apagado${d.nearbyReason ? ` (${reasons[d.nearbyReason] ?? d.nearbyReason})` : ""}`,
    }[d.nearby];
    rows.push(["Bluetooth directo", nearby]);
  }
  if (typeof d.appSessions === "number") {
    rows.push(["Sesiones UWB de root", `${d.appSessions} en este teléfono${d.prewarmed ? " (con esta persona, anticipada)" : ""}`]);
  }
  // Dónde se va el tiempo al conectar: cada paso con los segundos desde que abriste Localizar.
  if (d.connection) rows.push(["Conexión", d.connection]);
  if (d.history?.length) rows.push(["Eventos", d.history.join(" → ")]);
  // Cada vez que se cortó la señal con alguien con quien ya medía: cuánto duró, qué dijo iOS y qué hizo root.
  if (d.cuts?.length) rows.push(["Cortes", d.cuts.join("\n")]);
  if (d.compass) rows.push(["Brújula", d.compass]);
  if (d.waitingForIosMs !== undefined) {
    rows.push(["Esperando a iOS", `${Math.round(d.waitingForIosMs / 1000)} s de 120 (sin rearmarla, para ver si la retoma sola)`]);
  }
  if (d.resets) rows.push(["Rearmada sola", `${d.resets} ${d.resets === 1 ? "vez" : "veces"} (sin lecturas)`]);
  if (d.error) rows.push(["Error", d.error]);
  return (
    <details open className="w-full max-w-sm rounded-card border border-line bg-surface p-3 text-left text-[12px] text-ink-2">
      <summary className="cursor-pointer select-none font-semibold text-ink">Diagnóstico UWB</summary>
      {blocker && <p className="mb-0 mt-2 text-ink">{blocker}</p>}
      <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-3">{label}</dt>
            <dd className="m-0 whitespace-pre-line num-mono">{value}</dd>
          </div>
        ))}
      </dl>
      <BackgroundRows />
    </details>
  );
}

function ago(at: number | undefined, nowMs: number): string {
  if (!at) return "nunca";
  const s = Math.max(0, Math.round((nowMs - at) / 1000));
  return s < 120 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`;
}

/** Qué hizo este teléfono con la pantalla bloqueada (prueba de TestFlight). Solo en builds con el método. */
function BackgroundRows() {
  const [bg, setBg] = useState<FinderBackgroundDiagnostics | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    let alive = true;
    const load = () =>
      void getFinderBackgroundDiagnostics().then((next) => {
        if (!alive) return;
        setBg(next);
        setNowMs(Date.now());
      });
    load();
    const id = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  if (!bg) return null;
  const rows: [string, string][] = [
    [
      "Live Activity al bloquear",
      bg.liveActivityAtBackground === undefined ? "todavía no se bloqueó" : bg.liveActivityAtBackground ? "sí" : "no (sin ella iOS corta UWB)",
    ],
    ["Bloqueado desde", ago(bg.enteredBackgroundAt, nowMs)],
    ["Consultas bloqueado", `${bg.backgroundPolls} · última ${ago(bg.lastBackgroundPollAt, nowMs)}`],
    ["Sesiones bloqueado", `${bg.backgroundStarts} · última ${ago(bg.lastBackgroundStartAt, nowMs)}`],
    [
      "Lecturas bloqueado",
      `${bg.backgroundReadings} · última ${ago(bg.lastBackgroundReadingAt, nowMs)}${
        typeof bg.lastBackgroundDistance === "number" ? ` · ${bg.lastBackgroundDistance.toFixed(1)} m` : ""
      }`,
    ],
    ["Despertada por aviso", `${bg.wakes} · último ${ago(bg.lastWakeAt, nowMs)}`],
    ["Te buscan", bg.searching.length ? bg.searching.join(", ") : "nadie"],
    ["En fiesta (backend)", bg.active === undefined ? "?" : bg.active ? "sí" : "no"],
  ];
  if (bg.lastError) rows.push(["Error bloqueado", bg.lastError]);
  // GPS con el teléfono bloqueado (segunda etapa): solo en builds que lo traen.
  if (bg.locationBackgroundMode !== undefined) {
    const permission: Record<string, string> = {
      granted: "dado",
      reduced: "aproximada (no sirve)",
      prompt: "sin preguntar",
      denied: "negado",
    };
    rows.push(
      [
        "GPS bloqueado",
        !bg.locationBackgroundMode
          ? "este build no tiene el modo de ubicación"
          : bg.locationRunning
            ? `activo desde ${ago(bg.locationStartedAt, nowMs)}`
            : `apagado${bg.locationStopReason ? ` (${bg.locationStopReason})` : ""}`,
      ],
      ["Permiso de ubicación", permission[bg.locationPermission ?? ""] ?? bg.locationPermission ?? "?"],
      [
        "Ubicaciones enviadas",
        `${bg.backgroundFixesSent ?? 0} (guardadas ${bg.backgroundFixesSaved ?? 0}) · última ${ago(bg.lastBackgroundFixAt, nowMs)}${
          typeof bg.lastBackgroundFixAccuracy === "number" ? ` · ±${Math.round(bg.lastBackgroundFixAccuracy)} m` : ""
        }${bg.lastBackgroundFixStill ? " · quieto" : ""}`,
      ],
    );
    if (bg.locationError) rows.push(["Error GPS", bg.locationError]);
  }
  // Bluetooth directo con el teléfono bloqueado (Fase 3): solo en builds que lo traen.
  if (bg.bluetoothBackgroundModes !== undefined) {
    const link = bg.bluetooth;
    rows.push(
      [
        "Bluetooth bloqueado",
        !bg.bluetoothBackgroundModes
          ? "este build no tiene los modos de Bluetooth"
          : !bg.bluetoothPermission
            ? "sin permiso de Bluetooth"
            : bg.bluetoothKeysFriends === undefined
              ? "sin claves (fuera de una fiesta con el interruptor)"
              : `${link?.running ? "prendido" : "apagado"} · claves de ${bg.bluetoothKeysFriends} ${
                  bg.bluetoothKeysFriends === 1 ? "persona" : "personas"
                } (${ago(bg.bluetoothKeysAt, nowMs)})`,
      ],
      [
        "Tokens por Bluetooth",
        `${bg.bluetoothTokens ?? 0} bloqueado · última ${ago(bg.lastBluetoothTokenAt, nowMs)} · sesiones ${bg.bluetoothStarts ?? 0}`,
      ],
    );
    if (link?.running) {
      rows.push([
        "Intercambios",
        `escritos ${link.offersSent ?? 0}/${link.offersReceived ?? 0} · respuestas ${link.repliesSent ?? 0}/${link.repliesReceived ?? 0} (mandados/recibidos)`,
      ]);
    }
  }
  return (
    <div className="mt-3 border-t border-line pt-2">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-ink">Con el teléfono bloqueado</span>
        <button
          type="button"
          className="text-[12px] text-ink-3 underline"
          onClick={() => void resetFinderBackgroundDiagnostics().then(() => getFinderBackgroundDiagnostics().then(setBg))}
        >
          Borrar
        </button>
      </div>
      <dl className="m-0 mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-3">{label}</dt>
            <dd className="m-0 whitespace-pre-line num-mono">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

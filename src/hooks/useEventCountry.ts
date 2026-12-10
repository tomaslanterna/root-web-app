"use client";

import { useEffect, useSyncExternalStore } from "react";
import { PERMISSIONS_CHANGED } from "@/hooks/useAppPermissions";
import { watchAppVisibility } from "@/lib/appVisibility";
import { detectDeviceCountry } from "@/lib/deviceCountry";
import {
  UNKNOWN_EVENT_COUNTRY,
  getEventCountryState,
  setDetectedCountry,
  subscribeEventCountry,
} from "@/lib/eventCountry";
import { countryApi } from "@/services/country";

/** Al volver a la app no se vuelve a mirar si ya se hizo hace menos de esto. */
const RECHECK_MS = 10 * 60 * 1000;

/** De qué país se piden los eventos. `country` es null solo la primera vez que se abre, hasta detectarlo. */
export function useEventCountry() {
  return useSyncExternalStore(subscribeEventCountry, getEventCountryState, () => UNKNOWN_EVENT_COUNTRY);
}

/** Detecta el país al abrir, al volver a la app y al dar permiso de ubicación. Va montado una sola vez (layout). */
export function useEventCountrySync() {
  const { preference } = useEventCountry();

  useEffect(() => {
    // Con el país fijado a mano no se mira nada. Al hidratar todavía no se leyó lo guardado: se consulta directo.
    if (preference !== "auto" || getEventCountryState().preference !== "auto") return;
    let active = true;
    let lastCheck = 0;
    let lastRun = 0;
    const detect = async () => {
      const run = ++lastRun;
      lastCheck = Date.now();
      const country = (await detectDeviceCountry()) ?? (await countryApi.getConnectionCountry().catch(() => null));
      if (active && run === lastRun) setDetectedCountry(country);
    };
    const onPermissions = () => void detect();

    void detect();
    const unwatch = watchAppVisibility((visible) => {
      if (visible && Date.now() - lastCheck > RECHECK_MS) void detect();
    });
    window.addEventListener(PERMISSIONS_CHANGED, onPermissions);
    return () => {
      active = false;
      unwatch();
      window.removeEventListener(PERMISSIONS_CHANGED, onPermissions);
    };
  }, [preference]);
}

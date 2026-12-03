import axios from "axios";
import { debugLog } from "@/lib/debugLog";

declare module "axios" {
  interface AxiosRequestConfig { skipAuthRedirect?: boolean }
}

// En producción la URL es obligatoria (next.config.ts corta el build si falta). La IP local queda solo para
// desarrollo, así un deploy mal configurado no termina pegándole a una red ajena por HTTP.
const API_BASE_URL =
  process.env.NEXT_PUBLIC_BACKEND_API_URL ||
  process.env.BACKEND_PUBLIC_API_URL ||
  (process.env.NODE_ENV === "production" ? "" : "http://192.168.1.9:8080");

/**
 * Sin timeout, un backend saturado dejaba requests colgadas para siempre (y la pantalla cargando). 15 s por defecto;
 * las subidas (FormData) tienen 60 s, como el ReadTimeout del backend, porque desde datos móviles tardan más.
 * Las que pasan su propio `timeout` (push, fotos, KYC) lo mantienen. No hay reintentos automáticos: con el backend
 * saturado, reintentar solo suma carga.
 */
export const DEFAULT_TIMEOUT_MS = 15_000;
export const UPLOAD_TIMEOUT_MS = 60_000;

export const api = axios.create({
  baseURL: API_BASE_URL,
});

const isUpload = (data: unknown) => typeof FormData !== "undefined" && data instanceof FormData;

debugLog("Axios baseURL configured as:", api.defaults.baseURL);
api.interceptors.request.use(
  (config) => {
    // axios usa 0 ("sin límite") cuando nadie pasó uno.
    if (!config.timeout) config.timeout = isUpload(config.data) ? UPLOAD_TIMEOUT_MS : DEFAULT_TIMEOUT_MS;
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("root_jwt_token");
      if (token && config.headers && !config.headers.Authorization) {
        if (typeof config.headers.set === 'function') {
          config.headers.set("Authorization", `Bearer ${token}`);
        } else {
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // Solo un 401 cierra la sesión. Un 429/503 (servidor saturado) nunca: se muestra "probá en unos segundos"
    // (ver isServerBusyError en src/lib/apiErrors.ts) y no se reintenta solo.
    if (error.response && error.response.status === 401 && !error.config?.skipAuthRedirect) {
      if (typeof window !== "undefined" && !window.location.pathname.includes('/login') &&
          error.config?.headers?.Authorization === `Bearer ${localStorage.getItem('root_jwt_token')}`) {
        localStorage.removeItem('root_jwt_token');
        localStorage.removeItem('root_user');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

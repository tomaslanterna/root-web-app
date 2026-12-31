import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { api } from "@/lib/api";
import type { NotificationPage, NotificationPreferences } from "@/types/notifications";
import { parsePendingFollowRequests, type FollowRequestCount } from "@/lib/followRequestCount";
import {
  isPushStatusFresh,
  parsePushRegistration,
  parsePushStatus,
  shouldRegisterPushDevice,
  type PushRegistrationRecord,
  type PushStatusRecord,
} from "@/lib/pushRegistration";

export type PushState = "unsupported" | "off" | "enabling" | "enabled" | "denied" | "error";
const installationKey = "root_push_installation";
const registeredKey = "root_push_native_registered";
const preferenceKey = (userId: string) => `root_push_enabled_${userId}`;
/** Último registro / estado exitoso, para no repetir el PUT y el GET en cada arranque (ver src/lib/pushRegistration.ts). */
const registrationCacheKey = "root_push_registration";
const statusCacheKey = "root_push_status";

/** Se borra al cerrar sesión o desactivar: el próximo registro vuelve a ir al backend. */
function forgetPushCache() {
  localStorage.removeItem(registrationCacheKey);
  localStorage.removeItem(statusCacheKey);
}

export function supportsNativePush() {
  const platform = Capacitor.getPlatform();
  return Capacitor.isNativePlatform() && (platform === "android" || platform === "ios") && Capacitor.isPluginAvailable("PushNotifications");
}

export const supportsAndroidPush = supportsNativePush;

interface RootPushPlugin {
  status(): Promise<{ firebase: boolean }>;
}
const RootPush = registerPlugin<RootPushPlugin>("RootPush");
let firebaseReady: Promise<boolean> | null = null;

/** Mensaje cuando el build de Android salió sin Firebase (sin google-services.json). */
export const ANDROID_PUSH_UNAVAILABLE_MESSAGE = "Las notificaciones todavía no están disponibles en esta versión de la app. Actualizala y volvé a intentar.";

/**
 * En Android, `PushNotifications.register()` y `unregister()` llaman a `FirebaseMessaging.getInstance()`. Si el build
 * salió sin `android/app/google-services.json`, Firebase no arranca y esa excepción cierra la app: Capacitor la relanza
 * en su hilo de plugins y nunca llega a la página como un error. Por eso antes se le pregunta al plugin nativo RootPush
 * (android/.../push/RootPushPlugin.java) si Firebase está inicializado. Los builds sin ese plugin tampoco tienen
 * Firebase, así que cuentan como "no". iOS usa APNs directo y no necesita Firebase.
 */
export function nativePushReady(): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") return Promise.resolve(true);
  if (!Capacitor.isPluginAvailable("RootPush")) return Promise.resolve(false);
  // No cambia mientras vive el proceso: se pregunta una sola vez.
  firebaseReady ??= RootPush.status().then(({ firebase }) => firebase === true, () => false);
  return firebaseReady;
}

/** `unregister()` solo si Firebase está: si no, nunca hubo token FCM que borrar y la llamada cerraría la app. */
async function unregisterNative(): Promise<void> {
  if (await nativePushReady()) await PushNotifications.unregister();
}

function installationId() {
  let id = localStorage.getItem(installationKey);
  if (!id) {
    // getRandomValues also works during LAN live reload where randomUUID may not.
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
    id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    localStorage.setItem(installationKey, id);
  }
  return id;
}

const headers = (jwt: string) => ({ Authorization: `Bearer ${jwt}` });
export async function getPushAvailability(jwt: string): Promise<boolean> {
  const { data } = await api.get<{ enabled: boolean }>("/v1/push/status", {
    headers: headers(jwt),
    params: { platform: Capacitor.getPlatform() },
    timeout: 10000,
    skipAuthRedirect: true,
  });
  return data.enabled;
}
export async function registerPushDevice(jwt: string, id: string, token: string): Promise<void> {
  const platform = Capacitor.getPlatform() === "ios" ? "ios" : "android";
  await api.put(`/v1/push/devices/${id}`, { token, platform }, { headers: headers(jwt), timeout: 10000, skipAuthRedirect: true });
}
export async function removePushDevice(jwt: string, id: string): Promise<void> {
  await api.delete(`/v1/push/devices/${id}`, { headers: headers(jwt), timeout: 10000, skipAuthRedirect: true });
}

export async function getNotifications(offset = 0, limit = 30): Promise<NotificationPage> {
  const { data } = await api.get<NotificationPage>("/v1/notifications", { params: { offset, limit } });
  return data;
}

/** Solicitudes de seguimiento pendientes, del resumen de notificaciones (`null` con un backend viejo). */
export async function getPendingFollowRequestCount(): Promise<FollowRequestCount> {
  const { data } = await api.get<NotificationPage>("/v1/notifications", { params: { offset: 0, limit: 1 } });
  return parsePendingFollowRequests(data);
}

export async function markNotificationRead(id: string): Promise<void> {
  await api.patch(`/v1/notifications/${encodeURIComponent(id)}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.post("/v1/notifications/read-all");
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await api.get<NotificationPreferences>("/v1/users/me/notification-preferences");
  return data;
}

export async function updateNotificationPreferences(preferences: NotificationPreferences): Promise<NotificationPreferences> {
  const { data } = await api.put<NotificationPreferences>("/v1/users/me/notification-preferences", preferences);
  return data;
}

const uuidPattern = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

const isUuid = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);

/** Solicitudes de crews temporales: abre la crew (quien la creó ve ahí la lista de solicitudes). */
function crewPath(payload: Record<string, unknown>): string | null {
  return isUuid(payload.crew_id) ? `/crews/${payload.crew_id}` : null;
}

/** Afters: abre el detalle (el host ve ahí las solicitudes). El push nunca trae la dirección. */
function afterPath(payload: Record<string, unknown>): string | null {
  // data.url viene armado por el backend; solo se acepta si es exactamente /afters/<uuid>.
  if (typeof payload.url === "string" && /^\/afters\/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(payload.url)) return payload.url;
  const id = typeof payload.after_id === "string" ? payload.after_id : payload.id;
  return isUuid(id) ? `/afters/${id}` : null;
}

/**
 * Pantalla que abre una notificación (push o centro de notificaciones).
 * Solo navega si la notificación es para el usuario actual y los ids son UUID válidos.
 */
export function notificationPath(data: unknown, userId: string): string | null {
  if (!data || typeof data !== "object") return null;
  const payload = data as Record<string, unknown>;
  const type = payload.type;
  if (payload.recipient_id !== userId || typeof type !== "string") return null;
  switch (type) {
    case "chat.message":
      return isUuid(payload.chat_id) ? `/chat/${payload.chat_id}` : null;
    case "user.birthday":
      // /profile resuelve el username actual del usuario (data.username puede estar desactualizado).
      return "/profile";
    case "crew.finder_ping":
      // Alguien de la crew te está buscando en la fiesta: la pantalla de búsqueda, apuntando a esa persona.
      if (!isUuid(payload.crew_id)) return null;
      return isUuid(payload.user_id) ? `/crews/${payload.crew_id}/find?u=${payload.user_id}` : `/crews/${payload.crew_id}/find`;
    case "crew.join_request":
    case "crew.join_request.accepted":
    case "crew.join_request.rejected":
      // Crews temporales: abre la crew (quien la creó ve ahí la lista de solicitudes).
      return crewPath(payload);
    case "after.join_request":
    case "after.join_request.accepted":
    case "after.join_request.rejected":
    case "after.notice":
      return afterPath(payload);
    case "event_submission.published":
    case "event_submission.rejected":
      return "/events/submissions";
    case "social.follow_request":
      // Alguien pidió seguir tu perfil privado: la lista para aceptar o rechazar.
      return "/settings/follow-requests";
    case "social.follow":
    case "social.follow_accepted":
      // Nuevo seguidor / aceptaron tu solicitud: el perfil de esa persona.
      return typeof payload.username === "string" && /^[a-z0-9._-]{2,40}$/i.test(payload.username)
        ? `/profile/${encodeURIComponent(payload.username)}?from=notifications`
        : null;
    case "event.steps_ready":
      // Terminó la fiesta: al abrir, la app lee Salud y completa los pasos (usePostEventCatchUp).
      return "/dance-ranker";
    case "kyc.status":
      return "/settings";
    case "payments.reconnect":
      // Mercado Pago cortó la conexión de la cuenta con la que se cobran las transfers de entradas.
      return "/settings/payments";
  }
  if (type.startsWith("event.") && isUuid(payload.event_id)) return `/events/${payload.event_id}?origin=%2Fnotifications`;
  if (type.startsWith("post.") && isUuid(payload.post_id)) return `/posts/${payload.post_id}`;
  if (type.startsWith("crew.") && isUuid(payload.squad_id)) return `/chat/squad/${payload.squad_id}`;
  if (type.startsWith("community.") && isUuid(payload.community_id)) return `/communities/${payload.community_id}?origin=%2Fnotifications`;
  if (type.startsWith("transfer.") && isUuid(payload.transfer_id)) return `/transfers/${payload.transfer_id}`;
  return null;
}

export function notificationChatPath(data: unknown, userId: string): string | null {
  const path = notificationPath(data, userId);
  return path?.startsWith("/chat/") && !path.startsWith("/chat/squad/") ? path : null;
}

let currentSession: AndroidPushSession | null = null;
let nativeReset: Promise<void> = Promise.resolve();

export class AndroidPushSession {
  private stopped = false;
  private accepting = false;
  private handles: PluginListenerHandle[] = [];
  private registrations: Promise<void> = Promise.resolve();
  private setup: Promise<void>;
  private complete: (() => void) | undefined;
  private failed: ((error: Error) => void) | undefined;
  private enabling: Promise<void> | null = null;
  /** Activación pedida por la persona (no la reanudación al abrir): siempre va al backend. */
  private forceRegister = false;

  constructor(
    private jwt: string,
    private userId: string,
    private update: (state: PushState, error?: string) => void,
    private openChat: (path: string) => void,
  ) {
    // This module owns one native session across navigation.
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    currentSession = this;
    this.setup = supportsNativePush() ? nativeReset.then(() => this.addListeners()) : Promise.resolve();
    void this.setup.catch(() => { if (!this.stopped) this.update("error", "No pudimos preparar las notificaciones del dispositivo."); });
  }

  private async addListeners() {
    const registration = await PushNotifications.addListener("registration", ({ value }) => {
      if (this.stopped || !this.accepting) return;
      localStorage.setItem(registeredKey, "true");
      // Serialize token rotations, preserving the authenticated session that initiated them.
      this.registrations = this.registrations.catch(() => undefined).then(async () => {
        if (this.stopped || !this.accepting) return;
        const next = { userId: this.userId, installationId: installationId(), token: value };
        const known = parsePushRegistration(localStorage.getItem(registrationCacheKey));
        if (this.forceRegister || shouldRegisterPushDevice(known, next, Date.now())) {
          await registerPushDevice(this.jwt, next.installationId, value);
          const record: PushRegistrationRecord = { ...next, at: Date.now() };
          localStorage.setItem(registrationCacheKey, JSON.stringify(record));
        }
        if (this.stopped || !this.accepting) return;
        localStorage.setItem(preferenceKey(this.userId), "true");
        this.update("enabled");
        this.complete?.();
      });
      void this.registrations.catch(() => {
        if (!this.stopped) this.update("error", "No pudimos registrar este dispositivo. Intentá nuevamente.");
        this.failed?.(new Error("No pudimos registrar este dispositivo."));
      });
    });
    this.handles.push(registration);
    this.handles.push(await PushNotifications.addListener("registrationError", () => {
      if (this.stopped || !this.accepting) return;
      const error = new Error("No pudimos registrar las notificaciones. Revisá los ajustes del dispositivo.");
      this.update("error", error.message);
      this.failed?.(error);
    }));
    this.handles.push(await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
      if (this.stopped) return;
      const path = notificationPath(notification.data, this.userId);
      if (path) {
        const id = notification.data?.notification_id;
        if (isUuid(id)) void markNotificationRead(id).catch(() => undefined);
        this.openChat(path);
      }
    }));
  }

  enable(prompt = true): Promise<void> {
    if (this.enabling) return this.enabling;
    this.enabling = this.performEnable(prompt).finally(() => { this.enabling = null; });
    return this.enabling;
  }

  private async performEnable(prompt: boolean) {
    if (this.stopped || !supportsNativePush()) return;
    this.update("enabling");
    try {
      await this.setup;
      this.forceRegister = prompt;
      if (!await nativePushReady()) throw new Error(ANDROID_PUSH_UNAVAILABLE_MESSAGE);
      if (this.stopped) return;
      if (!await this.serverAvailable(prompt)) throw new Error("El servidor todavía no tiene las notificaciones configuradas.");
      if (this.stopped) return;
      let permission = await PushNotifications.checkPermissions();
      if (prompt && (permission.receive === "prompt" || permission.receive === "prompt-with-rationale")) {
        permission = await PushNotifications.requestPermissions();
      }
      if (this.stopped) return;
      if (permission.receive !== "granted") {
        this.update("denied", "Permití las notificaciones desde los ajustes del sistema y volvé a intentar.");
        return;
      }
      if (Capacitor.getPlatform() === "android") {
        await PushNotifications.createChannel({ id: "root_messages", name: "Notificaciones", description: "Mensajes, eventos y novedades de root", importance: 4, visibility: 0, vibration: true });
      }
      if (this.stopped) return;
      this.accepting = true;
      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("El servicio de notificaciones no respondió. Intentá nuevamente.")), 20000);
        this.complete = () => { clearTimeout(timeout); resolve(); };
        this.failed = error => { clearTimeout(timeout); reject(error); };
        void PushNotifications.register().catch(error => this.failed?.(error instanceof Error ? error : new Error("No pudimos activar las notificaciones.")));
      });
    } catch (error) {
      if (!this.stopped) this.update("error", error instanceof Error ? error.message : "No pudimos activar las notificaciones.");
      throw error;
    } finally { this.complete = undefined; this.failed = undefined; }
  }

  /** GET /v1/push/status, salvo que hace menos de un día haya dado "configurado" para esta cuenta. */
  private async serverAvailable(force: boolean): Promise<boolean> {
    if (!force && isPushStatusFresh(parsePushStatus(localStorage.getItem(statusCacheKey)), this.userId, Date.now())) return true;
    const enabled = await getPushAvailability(this.jwt);
    if (enabled) {
      const record: PushStatusRecord = { userId: this.userId, at: Date.now() };
      localStorage.setItem(statusCacheKey, JSON.stringify(record));
    } else localStorage.removeItem(statusCacheKey);
    return enabled;
  }

  async resume() {
    if (localStorage.getItem(preferenceKey(this.userId)) === "true") await this.enable(false);
  }

  async disable() {
    this.accepting = false;
    this.failed?.(new Error("Registro cancelado."));
    await this.registrations.catch(() => undefined);
    const id = localStorage.getItem(installationKey);
    if (id) await removePushDevice(this.jwt, id);
    forgetPushCache();
    localStorage.removeItem(preferenceKey(this.userId));
    localStorage.removeItem(registeredKey);
    // Server revocation is sufficient even if Google Play services is offline.
    await unregisterNative().catch(() => undefined);
    await PushNotifications.removeAllDeliveredNotifications().catch(() => undefined);
    if (!this.stopped) this.update("off");
  }

  async dispose(clearCurrent = true) {
    this.stopped = true;
    this.accepting = false;
    this.failed?.(new Error("Sesión cerrada."));
    await this.setup.catch(() => undefined);
    await Promise.allSettled(this.handles.map(handle => handle.remove()));
    if (clearCurrent && currentSession === this) currentSession = null;
  }

  async revokeForLogout() {
    await this.dispose(false);
    forgetPushCache();
    await this.registrations.catch(() => undefined);
    const id = localStorage.getItem(installationKey);
    let revoked = false;
    if (id) {
      try { await removePushDevice(this.jwt, id); revoked = true; } catch { /* Fall back to deleting the FCM token. */ }
    } else revoked = true;
    try { await unregisterNative(); revoked = true; } catch { /* Keep the session if neither revocation worked. */ }
    await PushNotifications.removeAllDeliveredNotifications().catch(() => undefined);
    if (!revoked) throw new Error("No pudimos desactivar las notificaciones. Conectate a internet y volvé a cerrar sesión.");
    localStorage.removeItem(registeredKey);
    if (currentSession === this) currentSession = null;
  }
}

/**
 * La hoja de permisos del primer inicio (PermissionsPrompt) ya obtuvo el permiso del sistema: registra este teléfono
 * con la sesión abierta, igual que "Activar notificaciones" en Ajustes pero sin volver a preguntar. Queda guardado como
 * activado, así que al abrir la app se sigue registrando solo (resume).
 */
export async function enablePushAfterSystemPermission() {
  if (currentSession && supportsNativePush()) await currentSession.enable(false);
}

export async function revokePushForLogout() {
  if (currentSession && supportsNativePush()) await currentSession.revokeForLogout();
}

export async function clearUnownedNativePush() {
  // Sin sesión (logout, 401): el próximo login tiene que volver a registrar el dispositivo.
  forgetPushCache();
  if (!supportsNativePush() || !localStorage.getItem(registeredKey)) return;
  nativeReset = nativeReset.then(async () => {
    try {
      await unregisterNative();
      localStorage.removeItem(registeredKey);
    } catch { /* Retry on the next unauthenticated startup. */ }
    await PushNotifications.removeAllDeliveredNotifications().catch(() => undefined);
  });
  await nativeReset;
}

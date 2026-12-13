/**
 * Un evento sin `endDate` termina 7 h después de empezar. Es el mismo valor que usa el backend
 * (`domain.EventDefaultDuration`) y el código nativo (iOS `RootNativeSession.swift`, Android `RootNativeLiveStatus` y
 * `RootLiveStepsService`): si cambia, cambia en todos lados a la vez.
 */
export const EVENT_DEFAULT_DURATION_MS = 7 * 60 * 60 * 1000;

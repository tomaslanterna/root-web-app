"use client";

import React from "react";
import { GoogleLogin, type CredentialResponse } from "@react-oauth/google";
import { Capacitor } from "@capacitor/core";
import { GoogleSignIn } from "@capawesome/capacitor-google-sign-in";
import { Button } from "@/components/ui/Button";

// Botón de Google para login y registro: en la app nativa usa el SDK de Google (token con el client web como
// audiencia); en la web, el botón de Google Identity Services.

const subscribeNativePlatform = () => () => {};

interface GoogleAuthButtonProps {
  onSuccess: (idToken: string) => void;
  onError: () => void;
  handleGoogleSuccess: (response: CredentialResponse) => void;
  /** Texto del botón web de Google: "continue_with" (login) o "signup_with" (registro). */
  text?: "continue_with" | "signup_with";
}

export function GoogleAuthButton({ onSuccess, onError, handleGoogleSuccess, text = "continue_with" }: GoogleAuthButtonProps) {
  const isNative = React.useSyncExternalStore(subscribeNativePlatform, () => Capacitor.isNativePlatform(), () => false);
  // El botón web de Google es un iframe de ancho fijo (en px, máximo 400): se mide el contenedor para que no se
  // salga de la pantalla en teléfonos angostos (antes 340 px fijos se cortaban en el registro).
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [buttonWidth, setButtonWidth] = React.useState<number | null>(null);
  React.useLayoutEffect(() => {
    if (isNative || !containerRef.current) return;
    const measure = () => {
      const width = containerRef.current?.clientWidth ?? 0;
      if (width > 0) setButtonWidth(Math.min(400, Math.floor(width)));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [isNative]);

  const handleNativeLogin = async () => {
    try {
      // Es obligatorio inicializar el plugin en JS antes de usarlo para evitar el EXC_BAD_ACCESS
      await GoogleSignIn.initialize({
        clientId:
          "964994558509-vbrduu76ftkdq80ms9f464ol3cujbgp3.apps.googleusercontent.com",
      });

      const result = await GoogleSignIn.signIn();

      if (result.idToken) {
        onSuccess(result.idToken);
      } else {
        onError();
      }
    } catch {
      onError();
    }
  };

  if (isNative) {
    return (
      <Button
        type="button"
        variant="outline"
        size="full"
        onClick={handleNativeLogin}
        className="h-[52px] gap-2.5 bg-ink hover:bg-white text-bg border-transparent text-base"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            fill="#4285F4"
          />
          <path
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            fill="#34A853"
          />
          <path
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            fill="#FBBC05"
          />
          <path
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            fill="#EA4335"
          />
        </svg>
        Continuar con Google
      </Button>
    );
  }

  return (
    <div ref={containerRef} className="w-full flex justify-center min-h-[44px]">
      {buttonWidth !== null && (
        <GoogleLogin
          key={buttonWidth}
          onSuccess={handleGoogleSuccess}
          onError={onError}
          useOneTap={false}
          shape="rectangular"
          theme="outline"
          size="large"
          text={text}
          width={String(buttonWidth)}
        />
      )}
    </div>
  );
}


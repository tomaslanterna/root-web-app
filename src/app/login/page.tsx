"use client";

import { TabScreen } from "@/components/TabScreen";
import React, { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Loader2, LifeBuoy, ChevronLeft } from "lucide-react";
import type { CredentialResponse } from "@react-oauth/google";
import { useLogin } from "@/hooks/useLogin";
import Image from "next/image";
import { RootLogo } from "@/components/ui/RootLogo";
import { ACCOUNT_DELETED_PARAM } from "@/hooks/useAccountDeletion";
import { AppleSignInButton } from "@/components/auth/AppleSignInButton";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";
import { SUPPORT_EMAIL } from "@/lib/support";

const subscribeNativePlatform = () => () => {};

// Se lee de la URL sin useSearchParams para no tener que envolver la página en Suspense.
const accountWasDeleted = () => new URLSearchParams(window.location.search).has(ACCOUNT_DELETED_PARAM);

export default function LoginPage() {
  return (
    <TabScreen tab="/login">
      <LoginScreen />
    </TabScreen>
  );
}

function LoginScreen() {
  const showDeletedNotice = React.useSyncExternalStore(subscribeNativePlatform, accountWasDeleted, () => false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { password: passwordLogin, google: googleLogin, error, setError, isLoading } = useLogin();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!email || !password) {
      setError("Por favor completa todos los campos.");
      return;
    }

    await passwordLogin.mutate({ email: email.trim(), password }).catch(() => undefined);
  };
  const googleAuthMutate = (idToken: string) => {
    setError("");
    void googleLogin.mutate(idToken).catch(() => undefined);
  };

  const handleGoogleSuccess = (credentialResponse: CredentialResponse) => {
    if (credentialResponse.credential) {
      googleAuthMutate(credentialResponse.credential);
    } else {
      setError("No se pudo obtener el token de Google.");
    }
  };

  const handleGoogleError = () => {
    setError("Falló la conexión con Google. Por favor intenta nuevamente.");
  };

  return (
    <div className="flex flex-col md:flex-row md:gap-10 lg:gap-16 max-md:fixed max-md:inset-0 max-md:overscroll-none md:-mt-[4.5rem] md:h-[calc(100dvh-3rem)] md:min-h-[540px] md:mb-6 bg-bg text-ink relative overflow-hidden">
      {/* Columna de imagen: solo desktop. Entra entera en el alto de la pantalla (en /login no hay barra flotante arriba:
          el layout reserva 6rem para ella y acá se recuperan con -mt). */}
      <div className="hidden md:block md:w-1/2 relative bg-black rounded-card overflow-hidden">
        <Image
          fill
          unoptimized
          src="https://images.unsplash.com/photo-1574169208507-84376144848b?q=80&w=2079&auto=format&fit=crop"
          alt=""
          className="w-full h-full object-cover opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-bg" />
        <div className="absolute bottom-10 left-10 right-10 z-20">
          <h2 className="font-display text-4xl lg:text-5xl text-ink mb-3">
            La escena <span className="text-accent">electrónica</span> en tus manos
          </h2>
          <p className="text-ink-2 text-base max-w-md">
            Conectá con tu crew, descubrí los mejores eventos y encontrá tu próxima fiesta.
          </p>
        </div>
      </div>

      {/* Formulario */}
      {/* En desktop la columna scrollea sola si la ventana es baja; my-auto centra sin cortar arriba ni abajo. */}
      {/* En mobile la pantalla es fija (como AccountRequiredScreen): no scrollea ni rebota si todo entra; en un teléfono
          chico scrollea solo esta columna. */}
      <div className="flex-1 min-h-0 md:w-1/2 flex flex-col overflow-y-auto overscroll-contain px-6 md:px-2 pt-[calc(1.5rem+var(--root-safe-top))] max-md:[@media(max-height:760px)]:pt-[calc(0.75rem+var(--root-safe-top))] md:pt-0 pb-[calc(var(--root-mobile-nav-clearance)+1.5rem)] max-md:[@media(max-height:760px)]:pb-[calc(var(--root-mobile-nav-clearance)+0.5rem)] md:pb-0 animate-fade-in">
        <div className="w-full max-w-md mx-auto my-auto md:py-2">
          <div className="flex flex-col gap-3.5">
            {/* Sin la barra de arriba en desktop, una salida para seguir viendo eventos sin cuenta */}
            <Link
              href="/events"
              className="hidden md:inline-flex w-fit items-center gap-1 -ml-1 mb-2 text-sm text-ink-3 hover:text-ink transition-colors focus-visible:outline-2 focus-visible:outline-accent rounded"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Ver eventos sin cuenta
            </Link>
            <h1 className="m-0">
              <RootLogo size={56} />
            </h1>
            {/* En desktop esta frase ya la dice la imagen de al lado, y en pantallas bajas (Safari, teléfonos chicos) se
                saca para que el login entre sin scroll. */}
            <p className="md:hidden max-md:[@media(max-height:760px)]:hidden text-base leading-normal text-ink-2">
              La red de la música electrónica. Encontrá la fiesta, armá tu crew, salí.
            </p>
          </div>

          {showDeletedNotice && (
            <p role="status" className="mt-6 mb-0 p-3.5 rounded-control border border-line-strong bg-surface text-sm text-ink">
              Tu cuenta fue eliminada.
            </p>
          )}

          <div className="mt-5 flex flex-col gap-3 [&>div]:w-full [&>div>div]:!w-full [&>div>div]:!flex [&>div>div]:!justify-center [&>div>div>iframe]:!max-w-full">
            <AppleSignInButton onError={setError} />
            <GoogleAuthButton
              onSuccess={googleAuthMutate}
              onError={handleGoogleError}
              handleGoogleSuccess={handleGoogleSuccess}
            />
          </div>

          <div className="my-4 max-md:[@media(max-height:760px)]:my-3 flex items-center gap-3">
            <span className="flex-1 h-px bg-white/10" />
            <span className="label-mono text-ink-3">o con tu email</span>
            <span className="flex-1 h-px bg-white/10" />
          </div>

          <form onSubmit={handleLogin} className="flex flex-col gap-3" noValidate>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="login-email" className="text-sm font-semibold">
                Email
              </label>
              <input
                id="login-email"
                name="email"
                autoComplete="username"
                required
                type="email"
                placeholder="vos@ejemplo.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-[52px] px-3.5 rounded-control bg-surface border border-line-strong text-base text-ink placeholder:text-ink-3 focus:outline-none focus:border-accent focus:border-[1.5px] transition-colors"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-baseline">
                <label htmlFor="login-password" className="text-sm font-semibold">
                  Contraseña
                </label>
                <Link
                  href="/forgot-password"
                  className="text-sm font-medium text-accent hover:text-accent-hover focus-visible:outline-2 focus-visible:outline-accent rounded"
                >
                  ¿La olvidaste?
                </Link>
              </div>
              <PasswordInput
                id="login-password"
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={event => setPassword(event.target.value)}
              />
            </div>

            {error && (
              <p role="alert" className="text-danger text-sm animate-fade-in">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="full"
              disabled={isLoading}
              className="mt-2 md:mt-1 h-[52px] text-base"
            >
              {isLoading ? (
                <Loader2 size={20} className="animate-spin" aria-label="Ingresando" />
              ) : (
                "Iniciar sesión"
              )}
            </Button>
          </form>

          <p className="mt-4 max-md:[@media(max-height:760px)]:mt-3 mb-0 text-center text-[15px] text-ink-2">
            ¿No tenés cuenta?{" "}
            <Link
              href="/register"
              className="font-semibold text-accent hover:text-accent-hover"
            >
              Creá una
            </Link>
          </p>

          {/* Soporte: pie aparte, separado del flujo de ingreso */}
          <footer className="mt-5 pt-4 max-md:[@media(max-height:760px)]:mt-3 max-md:[@media(max-height:760px)]:pt-3 md:mt-4 md:pt-3 border-t border-line">
            <a
              href={`mailto:${SUPPORT_EMAIL}`}
              className="group mx-auto w-fit flex items-center gap-3 rounded-control px-1 py-1 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="size-8 md:size-9 shrink-0 rounded-control bg-surface border border-line flex items-center justify-center text-ink-3 group-hover:text-accent transition-colors">
                <LifeBuoy className="size-4 md:size-[18px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex flex-col leading-tight">
                <span className="text-[11px] md:text-xs text-ink-3">¿Problemas para entrar? Escribinos</span>
                <span className="text-[13px] md:text-sm font-semibold text-accent truncate underline decoration-accent/40 underline-offset-[3px] group-hover:decoration-accent transition-colors">
                  {SUPPORT_EMAIL}
                </span>
              </span>
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}

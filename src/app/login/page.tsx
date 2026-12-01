"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/ui/PasswordInput";
import { Loader2 } from "lucide-react";
import type { CredentialResponse } from "@react-oauth/google";
import { useLogin } from "@/hooks/useLogin";
import Image from "next/image";
import { RootLogo } from "@/components/ui/RootLogo";
import { ACCOUNT_DELETED_PARAM } from "@/hooks/useAccountDeletion";
import { AppleSignInButton } from "@/components/auth/AppleSignInButton";
import { GoogleAuthButton } from "@/components/auth/GoogleAuthButton";

const subscribeNativePlatform = () => () => {};

// Se lee de la URL sin useSearchParams para no tener que envolver la página en Suspense.
const accountWasDeleted = () => new URLSearchParams(window.location.search).has(ACCOUNT_DELETED_PARAM);

export default function LoginPage() {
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
    <div className="flex flex-col md:flex-row min-h-[100dvh] bg-bg text-ink relative overflow-hidden">
      {/* Columna de imagen: solo desktop */}
      <div className="hidden md:block md:w-1/2 relative bg-black">
        <Image
          fill
          unoptimized
          src="https://images.unsplash.com/photo-1574169208507-84376144848b?q=80&w=2079&auto=format&fit=crop"
          alt=""
          className="w-full h-full object-cover opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-bg" />
        <div className="absolute bottom-12 left-12 right-12 z-20">
          <h2 className="font-display text-5xl text-ink mb-3">
            La escena <span className="text-accent">electrónica</span> en tus manos
          </h2>
          <p className="text-ink-2 text-base max-w-md">
            Conectá con tu crew, descubrí los mejores eventos y encontrá tu próxima fiesta.
          </p>
        </div>
      </div>

      {/* Formulario */}
      <div className="flex-1 md:w-1/2 flex flex-col justify-center px-6 md:px-12 pt-[calc(5.5rem+var(--root-safe-top))] md:pt-0 pb-[var(--root-mobile-nav-clearance)] md:pb-0 animate-fade-in max-w-md mx-auto w-full">
        <div className="flex flex-col gap-3.5">
          <h1 className="m-0">
            <RootLogo size={56} />
          </h1>
          <p className="text-base leading-normal text-ink-2">
            La red de la música electrónica. Encontrá la fiesta, armá tu crew, salí.
          </p>
        </div>

        {showDeletedNotice && (
          <p role="status" className="mt-6 mb-0 p-3.5 rounded-control border border-line-strong bg-surface text-sm text-ink">
            Tu cuenta fue eliminada.
          </p>
        )}

        <div className="mt-8 flex flex-col gap-3 [&>div]:w-full [&>div>div]:!w-full [&>div>div]:!flex [&>div>div]:!justify-center [&>div>div>iframe]:!max-w-full">
          <AppleSignInButton onError={setError} />
          <GoogleAuthButton
            onSuccess={googleAuthMutate}
            onError={handleGoogleError}
            handleGoogleSuccess={handleGoogleSuccess}
          />
        </div>

        <div className="my-6 flex items-center gap-3">
          <span className="flex-1 h-px bg-white/10" />
          <span className="label-mono text-ink-3">o con tu email</span>
          <span className="flex-1 h-px bg-white/10" />
        </div>

        <form onSubmit={handleLogin} className="flex flex-col gap-4" noValidate>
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
            className="mt-2 h-[52px] text-base"
          >
            {isLoading ? (
              <Loader2 size={20} className="animate-spin" aria-label="Ingresando" />
            ) : (
              "Iniciar sesión"
            )}
          </Button>
        </form>

        <p className="mt-5 text-center text-[15px] text-ink-2">
          ¿No tenés cuenta?{" "}
          <Link
            href="/register"
            className="font-semibold text-accent hover:text-accent-hover"
          >
            Creá una
          </Link>
        </p>
      </div>
    </div>
  );
}

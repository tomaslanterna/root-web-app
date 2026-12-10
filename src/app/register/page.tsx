'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { 
  Loader2, 
  Mail, 
  Lock, 
  ChevronRight, 
  User, 
  AtSign, 
  CalendarDays, 
  CreditCard,
  CheckCircle2,
  XCircle,
  MapPin
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CredentialResponse } from '@react-oauth/google';
import { GoogleAuthButton } from '@/components/auth/GoogleAuthButton';
import { authApi } from '@/services/auth';
import { useMutation } from '@/hooks/useMutation';
import { useAliasCheck } from '@/hooks/useAliasCheck';
import { useAuth } from '@/context/AuthContext';
import { FULL_NAME_ERROR, isFullName, normalizeFullName } from "@/lib/fullName";
import { TERMS_VERSION, needsProfileCompletion } from "@/lib/terms";
import { resetPasswordValidation } from "@/lib/passwordRecovery";
import { missingFields, missingFieldsMessage } from "@/lib/requiredFields";
import { apiErrorMessage } from "@/lib/apiErrors";
import { TermsCheckbox } from "@/components/ui/TermsCheckbox";
import { MissingFieldsHint } from "@/components/ui/MissingFieldsHint";
import { AliasInput } from "@/components/auth/AliasInput";
import { AppleSignInButton } from "@/components/auth/AppleSignInButton";
import type { RegisterInput } from "@/types/auth";

export default function RegisterPage() {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    name: '',
    alias: '',
    dob: '',
    documentId: '',
    country: '',
  });

  // Fuera de formData: no es un texto.
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  
  const aliasCheck = useAliasCheck(formData.alias);
  const aliasStatus = aliasCheck.status;
  const aliasRejected = aliasStatus === 'taken' || aliasStatus === 'invalid';

  // Todo es obligatorio menos el documento (ver handleRegister). Con algo sin completar no se puede registrar.
  const missing = missingFields([
    { label: 'email', value: formData.email },
    { label: 'nombre y apellido', value: formData.name },
    { label: formData.alias ? 'validar tu alias' : 'alias', value: formData.alias && aliasStatus === 'valid' },
    { label: 'fecha de nacimiento', value: formData.dob },
    { label: 'país', value: formData.country },
    { label: 'contraseña', value: formData.password },
    { label: 'confirmar la contraseña', value: formData.confirmPassword },
    { label: 'aceptar los términos', value: acceptedTerms },
  ]);

  const router = useRouter();
  const { login } = useAuth();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const { mutate: googleAuthMutate } = useMutation(
    async (idToken: string) => {
      const response = await authApi.googleLogin(idToken);
      return response;
    },
    {
      onSuccess: (data) => {
        login(data.token, data.user);
        // Con Google los términos se aceptan en /complete-profile (y ahí se completan los datos que falten).
        router.push(needsProfileCompletion(data.user) ? '/complete-profile' : '/events');
      },
      onError: (err) => {
        console.error('Error in Google Auth:', err);
        setError('Falló el registro con Google. Probá de nuevo.');
      }
    }
  );

  const handleGoogleSuccess = (credentialResponse: CredentialResponse) => {
    if (credentialResponse.credential) {
      googleAuthMutate(credentialResponse.credential);
    } else {
      setError('No se pudo obtener el token de Google.');
    }
  };

  const handleGoogleError = () => {
    setError('Falló la conexión con Google. Probá de nuevo.');
  };

  const { mutate: registerMutate } = useMutation(
    async (registerData: RegisterInput) => {
      const response = await authApi.register(registerData);
      return response;
    },
    {
      onSuccess: () => {
        // Automatically redirect to login after successful registration
        router.push('/login');
      },
      onError: (err) => {
        if (err.response?.status === 409) {
          setError('El correo electrónico o alias ya está en uso.');
        } else if (err.response?.status === 400) {
          setError(apiErrorMessage(err, 'Los datos ingresados no son válidos.'));
        } else {
          setError('Ocurrió un error inesperado al registrarse.');
        }
        setIsLoading(false);
      }
    }
  );

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // El botón ya está deshabilitado si falta algo; esto cubre los otros caminos para enviar (Enter del teclado).
    if (missing.length > 0) {
      setError(missingFieldsMessage(missing));
      return;
    }

    if (!isFullName(formData.name)) {
      setError(FULL_NAME_ERROR);
      return;
    }

    const passwordError = resetPasswordValidation(formData.password, formData.confirmPassword);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    // El documento es opcional (Apple 5.1.1: no pedir datos que no hacen falta para usar la app). Si se carga, se
    // usa al verificar la identidad para comparar con el documento de la foto.
    const documentId = formData.documentId.trim();
    if (documentId && !/^\d{7,}$/.test(documentId)) {
      setError('El documento debe contener solo números y tener más de 6 cifras.');
      return;
    }

    const today = new Date();
    const dobDate = new Date(formData.dob);
    let age = today.getFullYear() - dobDate.getFullYear();
    const m = today.getMonth() - dobDate.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < dobDate.getDate())) {
      age--;
    }

    if (dobDate > today) {
      setError('La fecha de nacimiento no puede ser en el futuro.');
      return;
    }
    
    if (age < 18) {
      setError('Tenés que ser mayor de 18 años para registrarte.');
      return;
    }

    setIsLoading(true);
    
    // API expects name, username, email, password, dob, documentId
    registerMutate({
      name: normalizeFullName(formData.name),
      username: formData.alias,
      email: formData.email.trim(),
      password: formData.password,
      dob: formData.dob,
      documentId: documentId || undefined,
      country: formData.country,
      acceptedTerms: true,
      termsVersion: TERMS_VERSION,
    }).catch(() => undefined);
  };

  // Determine border color for alias input
  const getAliasBorderColor = () => {
    if (aliasStatus === 'valid') return 'border-green-500 focus:border-green-500 focus:ring-green-500/50';
    if (aliasRejected) return 'border-red-500 focus:border-red-500 focus:ring-red-500/50';
    return 'border-white/10 focus:border-acid-lime/50 focus:ring-acid-lime/50';
  };

  return (
    <div className="flex flex-col md:flex-row min-h-[100dvh] bg-obsidian text-white relative overflow-hidden">
      
      {/* Left Column (Image) - Desktop Only */}
      <div className="hidden md:block md:w-1/2 relative bg-black">
        <img 
          src="https://images.unsplash.com/photo-1574169208507-84376144848b?q=80&w=2079&auto=format&fit=crop" 
          alt="Root Web App" 
          className="w-full h-full object-cover opacity-60" 
        />
        <div className="absolute inset-0 bg-gradient-to-r from-transparent to-[#0B0D10]" />
        
        <div className="absolute bottom-12 left-12 right-12 z-20">
          <h2 className="text-4xl font-black uppercase tracking-tight text-white mb-2">
            Unite a la <span className="text-[#D4FF00]">comunidad</span>.
          </h2>
          <p className="text-neutral-300 font-medium max-w-md">
            Creá tu cuenta, armá tu perfil Raver y empezá a conectar con miles de amantes de la electrónica.
          </p>
        </div>
      </div>

      {/* Right Column (Form) */}
      <div className="flex-1 md:w-1/2 flex flex-col justify-center px-6 md:px-12 py-12 z-10 animate-fade-in relative max-w-md mx-auto w-full h-screen overflow-y-auto no-scrollbar">
        {/* Background cinematic elements (mobile only) */}
        <div className="md:hidden absolute top-0 left-0 w-full h-1/2 bg-gradient-to-b from-[#D4FF00]/10 to-transparent pointer-events-none opacity-50 blur-3xl" />
        <div className="md:hidden absolute bottom-0 right-0 w-3/4 h-3/4 bg-gradient-to-tl from-[#D4FF00]/5 to-transparent pointer-events-none opacity-30 blur-2xl rounded-full" />
        
        <div className="mb-10 text-center">
          <h1 className="text-4xl font-black tracking-tighter mb-2 text-white drop-shadow-md">
            root<span className="text-acid-lime">.</span>
          </h1>
          <p className="text-neutral-400 text-sm font-medium tracking-wide">
            Sumate a la red
          </p>
        </div>

        <form onSubmit={handleRegister} className="space-y-4">
          {/* Email */}
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
              <Mail size={18} />
            </div>
            <input
              type="email"
              name="email"
              required
              placeholder="Email"
              value={formData.email}
              onChange={handleChange}
              className="w-full bg-[#14171F]/80 backdrop-blur-md border border-white/10 rounded-2xl py-3.5 pl-11 pr-4 text-white placeholder:text-neutral-500 focus:outline-none focus:border-acid-lime/50 focus:ring-1 focus:ring-acid-lime/50 transition-all font-medium text-sm"
            />
          </div>

          {/* Nombre */}
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
              <User size={18} />
            </div>
            <input
              type="text"
              name="name"
              required
              placeholder="Nombre y apellido"
              autoComplete="name"
              aria-label="Nombre y apellido"
              value={formData.name}
              onChange={handleChange}
              className="w-full bg-[#14171F]/80 backdrop-blur-md border border-white/10 rounded-2xl py-3.5 pl-11 pr-4 text-white placeholder:text-neutral-500 focus:outline-none focus:border-acid-lime/50 focus:ring-1 focus:ring-acid-lime/50 transition-all font-medium text-sm"
            />
          </div>

          {/* Alias */}
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
              <AtSign size={18} />
            </div>
            <AliasInput
              name="alias"
              placeholder="Alias (sin espacios)"
              aria-label="Alias, sin espacios"
              aria-invalid={aliasRejected}
              aria-describedby="register-alias-help"
              value={formData.alias}
              onValueChange={(alias) => setFormData((prev) => ({ ...prev, alias }))}
              className={cn(
                "w-full bg-[#14171F]/80 backdrop-blur-md border rounded-2xl py-3.5 pl-11 pr-[100px] text-white placeholder:text-neutral-500 focus:outline-none focus:ring-1 transition-all font-medium text-sm",
                getAliasBorderColor()
              )}
            />
            
            {/* Alias Validation Icon */}
            <div className="absolute inset-y-0 right-[85px] flex items-center pointer-events-none">
              {aliasStatus === 'valid' && <CheckCircle2 size={16} className="text-green-500 animate-fade-in" />}
              {aliasRejected && <XCircle size={16} className="text-red-500 animate-fade-in" />}
            </div>

            {/* Validate Button */}
            <div className="absolute inset-y-0 right-0 pr-1.5 flex items-center">
              <button
                type="button"
                onClick={aliasCheck.check}
                disabled={!formData.alias || aliasStatus === 'loading'}
                className="bg-white/5 hover:bg-white/10 disabled:opacity-50 text-white text-[10px] font-bold uppercase tracking-wider px-3 py-2 rounded-xl transition-colors border border-white/10 flex items-center gap-1.5"
              >
                {aliasStatus === 'loading' ? (
                  <Loader2 size={14} className="animate-spin text-acid-lime" />
                ) : (
                  'Validar'
                )}
              </button>
            </div>
          </div>
          
          <p
            id="register-alias-help"
            aria-live="polite"
            className={cn("text-xs px-2 m-0 empty:hidden", aliasCheck.message ? "text-red-400" : "text-neutral-400")}
          >
            {aliasCheck.message || (formData.alias && aliasStatus === 'idle' ? 'Tocá "Validar" para confirmar que esté libre.' : '')}
          </p>

          {/* Fecha de nacimiento (con etiqueta: el campo de fecha solo mostraba "dd/mm/aaaa") */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="register-dob" className="pl-1 text-xs font-semibold text-neutral-400">
              Fecha de nacimiento
            </label>
            <div className="relative group">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
                <CalendarDays size={18} />
              </div>
              <input
                id="register-dob"
                type="date"
                name="dob"
                required
                value={formData.dob}
                onChange={handleChange}
                className="w-full bg-[#14171F]/80 backdrop-blur-md border border-white/10 rounded-2xl py-3.5 pl-11 pr-4 text-white placeholder:text-neutral-500 focus:outline-none focus:border-acid-lime/50 focus:ring-1 focus:ring-acid-lime/50 transition-all font-medium text-sm [color-scheme:dark]"
              />
            </div>
          </div>

          {/* Documento: opcional, en su propia fila (en media fila se cortaba "DNI / Pasaporte") */}
          <div className="flex flex-col gap-1.5">
            <div className="relative group">
              <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
                <CreditCard size={18} />
              </div>
              <input
                type="text"
                inputMode="numeric"
                name="documentId"
                aria-describedby="register-document-help"
                placeholder="Documento (opcional)"
                value={formData.documentId}
                onChange={handleChange}
                className="w-full bg-[#14171F]/80 backdrop-blur-md border border-white/10 rounded-2xl py-3.5 pl-11 pr-4 text-white placeholder:text-neutral-500 focus:outline-none focus:border-acid-lime/50 focus:ring-1 focus:ring-acid-lime/50 transition-all font-medium text-sm"
              />
            </div>
            <p id="register-document-help" className="pl-1 text-xs text-neutral-500 m-0">
              Solo se usa si después verificás tu identidad.
            </p>
          </div>

          {/* Country */}
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
              <MapPin size={18} />
            </div>
            <select
              name="country"
              required
              value={formData.country}
              onChange={handleChange}
              className="w-full bg-[#14171F]/80 backdrop-blur-md border border-white/10 rounded-2xl py-3.5 pl-11 pr-4 text-white placeholder:text-neutral-500 focus:outline-none focus:border-acid-lime/50 focus:ring-1 focus:ring-acid-lime/50 transition-all font-medium text-sm appearance-none"
            >
              <option value="" disabled className="text-neutral-500">Elegí tu país</option>
              <option value="AR">Argentina</option>
              <option value="BO">Bolivia</option>
              <option value="BR">Brasil</option>
              <option value="CL">Chile</option>
              <option value="CO">Colombia</option>
              <option value="CR">Costa Rica</option>
              <option value="EC">Ecuador</option>
              <option value="SV">El Salvador</option>
              <option value="GT">Guatemala</option>
              <option value="HN">Honduras</option>
              <option value="MX">México</option>
              <option value="NI">Nicaragua</option>
              <option value="PA">Panamá</option>
              <option value="PY">Paraguay</option>
              <option value="PE">Perú</option>
              <option value="DO">República Dominicana</option>
              <option value="UY">Uruguay</option>
              <option value="VE">Venezuela</option>
              <option value="ES">España</option>
              <option value="US">Estados Unidos</option>
            </select>
          </div>

          {/* Passwords */}
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
              <Lock size={18} />
            </div>
            <input
              type="password"
              name="password"
              required
              placeholder="Contraseña"
              value={formData.password}
              onChange={handleChange}
              className="w-full bg-[#14171F]/80 backdrop-blur-md border border-white/10 rounded-2xl py-3.5 pl-11 pr-4 text-white placeholder:text-neutral-500 focus:outline-none focus:border-acid-lime/50 focus:ring-1 focus:ring-acid-lime/50 transition-all font-medium text-sm"
            />
          </div>

          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-neutral-500 group-focus-within:text-acid-lime transition-colors">
              <Lock size={18} />
            </div>
            <input
              type="password"
              name="confirmPassword"
              required
              placeholder="Confirmar Contraseña"
              value={formData.confirmPassword}
              onChange={handleChange}
              className="w-full bg-[#14171F]/80 backdrop-blur-md border border-white/10 rounded-2xl py-3.5 pl-11 pr-4 text-white placeholder:text-neutral-500 focus:outline-none focus:border-acid-lime/50 focus:ring-1 focus:ring-acid-lime/50 transition-all font-medium text-sm"
            />
          </div>

          <TermsCheckbox checked={acceptedTerms} onChange={setAcceptedTerms} />

          {error && (
            <div className="text-red-400 text-xs font-semibold px-2 text-center animate-fade-in">
              {error}
            </div>
          )}

          <div className="pt-6">
            <Button
              type="submit"
              variant="primary"
              size="full"
              disabled={isLoading || missing.length > 0 || !acceptedTerms}
              aria-describedby="register-missing"
              className="group py-4 rounded-2xl flex items-center justify-center gap-2 relative overflow-hidden disabled:opacity-50"
            >
              {isLoading ? (
                <Loader2 size={20} className="animate-spin text-neutral-950" />
              ) : (
                <>
                  <span className="relative z-10 text-neutral-950 font-black">REGISTRARSE</span>
                  <ChevronRight size={18} className="relative z-10 text-neutral-950/80 group-hover:translate-x-1 transition-transform" />
                </>
              )}
            </Button>
            <MissingFieldsHint id="register-missing" missing={missing} />
          </div>
        </form>

        <div className="my-6 flex items-center gap-4 before:flex-1 before:border-t before:border-white/10 after:flex-1 after:border-t after:border-white/10">
          <span className="text-xs font-bold text-neutral-500 uppercase tracking-widest">o</span>
        </div>

        <div className="flex flex-col items-center gap-3 [&>div]:w-full [&>div>div]:!w-full [&>div>div]:!flex [&>div>div]:!justify-center [&>div>div>iframe]:!max-w-full">
          {/* Con Apple, igual que con Google, los términos se aceptan después en /complete-profile. */}
          <AppleSignInButton onError={setError} />
          <GoogleAuthButton
            onSuccess={googleAuthMutate}
            onError={handleGoogleError}
            handleGoogleSuccess={handleGoogleSuccess}
            text="signup_with"
          />
        </div>

        <div className="mt-8 mb-4 text-center">
          <p className="text-neutral-500 text-xs font-medium">
            ¿Ya tenés cuenta?{' '}
            <Link href="/login" className="text-acid-lime font-bold hover:underline underline-offset-4">
              Iniciá sesión
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

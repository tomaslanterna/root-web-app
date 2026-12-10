"use client";

import type { ChangeEvent, InputHTMLAttributes } from "react";
import { cleanAlias, nextAlias } from "@/lib/alias";

interface AliasInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "onKeyDown"> {
  value: string;
  onValueChange: (alias: string) => void;
}

/** Campo del alias: no deja entrar espacios, se escriban, se peguen o los ponga el teclado. El estilo lo da cada pantalla. */
export function AliasInput({ value, onValueChange, ...props }: AliasInputProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const next = nextAlias(value, input.value);
    if (next !== input.value) {
      // Al corregir el valor, React manda el cursor al final: se lo deja donde estaba.
      const caret = Math.min(next.length, cleanAlias(input.value.slice(0, input.selectionStart ?? input.value.length)).length);
      requestAnimationFrame(() => {
        if (document.activeElement === input && input.value === next) input.setSelectionRange(caret, caret);
      });
    }
    if (next !== value) onValueChange(next);
  };

  return (
    <input
      {...props}
      type="text"
      value={value}
      onChange={handleChange}
      // Frena la barra espaciadora antes de que se vea; los teclados que no mandan la tecla los cubre handleChange.
      onKeyDown={(event) => {
        if (event.key === " ") event.preventDefault();
      }}
      required
      autoComplete="off"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
    />
  );
}

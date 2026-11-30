import type { WallReaction } from "@/types/communities";

/**
 * Reacciones del muro: un solo emoji del teclado del celular (con tono de piel, uniones como 👩‍💻, banderas o
 * keycaps). El backend valida lo mismo (domain.IsSingleEmoji); esto solo evita mandar algo que va a rechazar.
 */

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const FLAG = /^\p{Regional_Indicator}{2}$/u;
const KEYCAP = /^[0-9#*]️?⃣$/u;
// Lo único que puede acompañar al pictograma dentro del mismo emoji.
const ALLOWED = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|︎|[\u{E0020}-\u{E007F}])+$/u;

function graphemes(value: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(value), (part) => part.segment);
  }
  return Array.from(value);
}

export function isSingleEmoji(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || new TextEncoder().encode(trimmed).length > 32) return false;
  if (graphemes(trimmed).length !== 1) return false;
  if (FLAG.test(trimmed) || KEYCAP.test(trimmed)) return true;
  return PICTOGRAPHIC.test(trimmed) && ALLOWED.test(trimmed) && !trimmed.startsWith("‍") && !trimmed.endsWith("‍");
}

/** El primer emoji de lo que se escribió (p. ej. si el teclado mandó "🔥🔥" o "🔥 "), o null si no hay uno válido. */
export function firstEmoji(value: string): string | null {
  for (const part of graphemes(value.trim())) {
    if (isSingleEmoji(part)) return part;
  }
  return null;
}

/** Reacciones rápidas: atajos a emojis comunes del teclado; con "+" se puede poner cualquier otro. */
export const QUICK_REACTIONS = ["❤️", "🔥", "😂", "😍", "🙌", "😮"] as const;

/** Pone o saca la reacción de quien mira, sin esperar al servidor. */
export function applyReactionToggle(reactions: WallReaction[], emoji: string): WallReaction[] {
  const existing = reactions.find((reaction) => reaction.emoji === emoji);
  if (!existing) return [...reactions, { emoji, count: 1, reacted: true }];
  const next = existing.reacted
    ? { ...existing, count: existing.count - 1, reacted: false }
    : { ...existing, count: existing.count + 1, reacted: true };
  return reactions.flatMap((reaction) => (reaction.emoji !== emoji ? [reaction] : next.count > 0 ? [next] : []));
}

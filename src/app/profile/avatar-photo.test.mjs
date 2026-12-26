import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), "utf8");
const profile = read("./[username]/page.tsx");
const settings = read("../settings/page.tsx");
const sheet = read("../../components/profile/ProfilePhotoSheet.tsx");
const longPress = read("../../hooks/useLongPress.ts");

test("tocar la foto la muestra grande; en tu perfil sin foto abre la hoja para subirla", () => {
  assert.match(profile, /onTap:\s*\(\)\s*=>\s*\{\s*if \(avatarSrc\) setViewingAvatar\(true\);\s*else if \(isMyProfile\) setShowPhotoSheet\(true\)/);
  assert.match(profile, /<EditProfileSheet[\s\S]{0,120}onChangePhoto=\{\(\) => setShowPhotoSheet\(true\)\}/, "la foto se cambia desde Editar perfil");
  assert.match(profile, /<ProfilePhotoSheet\s+isOpen=\{showPhotoSheet\}/);
  assert.match(profile, /\{\.\.\.avatarPress\}/, "la foto recibe los handlers de toque y mantener");
});

test("mantener apretada la foto muestra la vista previa y soltar la cierra", () => {
  assert.match(profile, /onLongPress:\s*\(\)\s*=>\s*\{\s*if \(avatarSrc\) setPeekingAvatar\(true\)/);
  assert.match(profile, /onRelease:\s*\(\)\s*=>\s*setPeekingAvatar\(false\)/);
  assert.match(profile, /<AvatarPeek\s+open=\{peekingAvatar \|\| viewingAvatar\}/);
  assert.match(profile, /\[-webkit-touch-callout:none\]/, "sin el menú del sistema de iOS al mantener");
});

test("el gesto distingue toque de mantener y no cuenta el click al soltar", () => {
  assert.match(longPress, /swallowClick\.current = true/);
  assert.match(longPress, /if \(swallowClick\.current\)[\s\S]{0,80}preventDefault/);
  assert.match(longPress, /swallowClick\.current = false;\s*clearTimer\(\)/, "un toque nuevo resetea el click ignorado");
  assert.match(longPress, /MOVE_TOLERANCE_PX/, "si el dedo se mueve es scroll, no mantener");
});

test("Ajustes y el perfil usan la misma hoja de foto, sin llamadas a la API en los componentes", () => {
  assert.match(settings, /<ProfilePhotoSheet isOpen=\{showEditModal\}/);
  assert.doesNotMatch(settings, /usersApi\.(updateAvatar|removeAvatar)/);
  assert.doesNotMatch(sheet, /usersApi|from "@\/lib\/api"/);
  assert.match(sheet, /useProfilePhoto\(\)/);
  assert.match(sheet, /compressImageToJpeg\(/, "la foto se comprime a JPEG antes de subirla");
});

test("la hoja muestra la foto con una URL que carga, no la de la sesión", () => {
  const hook = read("../../hooks/useProfilePhoto.ts");
  // El login guarda avatarUrl como clave de S3 (o una URL firmada que vence): la hoja pide la actual al abrirse.
  assert.match(hook, /export function useCurrentProfilePhoto/);
  assert.match(hook, /usersApi\s*\.getUserProfile\(username\)/);
  assert.match(sheet, /useCurrentProfilePhoto\(isOpen, currentPhoto\)/);
  assert.doesNotMatch(sheet, /src=\{user\.avatarUrl\}/, "nunca la avatarUrl cruda de la sesión");
  assert.match(sheet, /onError=\{/, "si no carga, la inicial en vez de una imagen rota");
  assert.match(profile, /currentPhoto=\{avatarSrc\}/);
});

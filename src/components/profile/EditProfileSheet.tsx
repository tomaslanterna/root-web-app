"use client";

import { useState } from "react";
import { GlassSheet } from "@/components/ui/GlassSheet";
import { NameUsernameSheet } from "@/components/settings/NameUsernameSheet";
import { SettingsRow } from "@/components/settings/SettingsList";
import { useAuth } from "@/context/AuthContext";

interface EditProfileSheetProps {
  open: boolean;
  onClose: () => void;
  /** Abre la hoja de la foto de perfil, que vive en la pantalla. */
  onChangePhoto: () => void;
}

/** "Editar perfil": la foto y el nombre, con las mismas hojas que Configuración. */
export function EditProfileSheet({ open, onClose, onChangePhoto }: EditProfileSheetProps) {
  const { user } = useAuth();
  const [showName, setShowName] = useState(false);
  return (
    <>
      <GlassSheet open={open} onClose={onClose} title="Editar perfil" closeLabel="Cerrar">
        <div className="px-2 pb-3 pt-1">
          <div className="settings-card">
            <SettingsRow
              icon="photo"
              label="Foto de perfil"
              onClick={() => {
                onClose();
                onChangePhoto();
              }}
            />
            <SettingsRow
              icon="name"
              label="Nombre y usuario"
              detail={user?.username && `@${user.username}`}
              onClick={() => {
                onClose();
                setShowName(true);
              }}
            />
          </div>
        </div>
      </GlassSheet>
      <NameUsernameSheet open={showName} onClose={() => setShowName(false)} />
    </>
  );
}

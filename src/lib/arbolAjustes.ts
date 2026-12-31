import { useEffect, useState } from 'react';
import { onSettingsPulled, readSetting, saveSetting } from './settingsSync';

/** Casillas del árbol del repertorio. Están en Ajustes; se guardan con la cuenta, como antes. */
export type AjusteArbol = 'tabiya-porcentajes' | 'tabiya-nombres-rama' | 'tabiya-arbol-aciertos';

/** Lee el valor guardado: sin nada guardado, el valor por defecto; '0' es apagado y cualquier otro valor, encendido. */
export function leerAjusteArbol(guardado: string | null, porDefecto: boolean): boolean {
  return guardado === null ? porDefecto : guardado !== '0';
}

/** Un ajuste del árbol, que se actualiza al cambiarlo en Ajustes o al traer los de la cuenta. */
export function useAjusteArbol(clave: AjusteArbol, porDefecto: boolean) {
  const leer = () => leerAjusteArbol(readSetting(clave), porDefecto);
  const [encendido, setEncendido] = useState(leer);
  useEffect(() => onSettingsPulled(() => setEncendido(leer())), [clave]); // eslint-disable-line react-hooks/exhaustive-deps
  const cambiar = (v: boolean) => { setEncendido(v); saveSetting(clave, v ? '1' : '0'); };
  return [encendido, cambiar] as const;
}

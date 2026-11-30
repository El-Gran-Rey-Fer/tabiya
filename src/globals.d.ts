/// <reference types="vite-plugin-pwa/client" />
/** Cuenta de prueba para las vistas previas; null en la app publicada (ver vite.config.ts). */
declare const __TEST_LOGIN__: { email: string; password: string } | null;
declare const __APP_VERSION__: string;
/** Commit con el que se construyó esta copia de la app (el mismo que sirve /version.json); null en local. */
declare const __APP_SHA__: string | null;

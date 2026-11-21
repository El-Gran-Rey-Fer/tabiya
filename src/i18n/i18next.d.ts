import 'i18next';
import type es from './es.json';

// Claves tipadas: t('una.clave') solo compila si existe en es.json.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof es };
    returnNull: false;
  }
}

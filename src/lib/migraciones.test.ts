// Reglas de las migraciones de supabase/migrations (las comprueba esta prueba):
// 1. Dos archivos no pueden compartir número de versión (los 14 dígitos antes del primer guion bajo).
//    Los duplicados antiguos que ya existían se listan en EXCEPCIONES_DUPLICADAS, sin tocar ninguna migración.
// 2. Cada nombre cumple el formato NNNNNNNNNNNNNN_nombre.sql.
// 3. Desde la versión 20261240000000, cada migración incluye: notify pgrst, 'reload schema'.
// 4. Desde la versión 20261240000000, una migración nueva no es destructiva (nada de drop table,
//    drop column, truncate ni delete from sin where) y es repetible (create table con if not exists,
//    create function con or replace).
// Las migraciones anteriores a 20261240000000 solo cuentan para la regla 1 y la 2.
import { describe, expect, it } from 'vitest';

// Contenido de cada migración, leído al compilar con Vite (sin depender de Node en el tsconfig de la app).
const ARCHIVOS_SQL = import.meta.glob('../../supabase/migrations/*.sql', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const DESDE = 20261240000000;
// Duplicados de versión que ya existían antes de esta prueba. Vacía a propósito: hoy no hay ninguno.
const EXCEPCIONES_DUPLICADAS = new Set<string>();

type Migracion = { nombre: string; sql: string };

const FORMATO = /^\d{14}_[a-z0-9_]+\.sql$/;

function versionDe(nombre: string): string {
  return nombre.split('_')[0];
}

function esNueva(nombre: string): boolean {
  return Number(versionDe(nombre)) >= DESDE;
}

function sentenciasSinDestruir(sql: string): string[] {
  // Devuelve las sentencias problemáticas de una migración nueva.
  const problemas: string[] = [];
  if (/\bdrop\s+table\b/i.test(sql)) problemas.push('drop table');
  if (/\bdrop\s+column\b/i.test(sql)) problemas.push('drop column');
  if (/\btruncate\b/i.test(sql)) problemas.push('truncate');
  for (const sentencia of sql.split(';')) {
    if (/\bdelete\s+from\b/i.test(sentencia) && !/\bwhere\b/i.test(sentencia)) problemas.push('delete from sin where');
  }
  return problemas;
}

function noRepetibles(sql: string): string[] {
  const problemas: string[] = [];
  for (const m of sql.matchAll(/\bcreate\s+table\s+(if\s+not\s+exists\s+)?/gi)) {
    if (!m[1]) problemas.push('create table sin if not exists');
  }
  for (const m of sql.matchAll(/\bcreate\s+(or\s+replace\s+)?function\b/gi)) {
    if (!m[1]) problemas.push('create function sin or replace');
  }
  return problemas;
}

// Devuelve la lista de problemas (vacía si todo está bien).
function revisar(migraciones: Migracion[], excepciones: Set<string> = EXCEPCIONES_DUPLICADAS): string[] {
  const problemas: string[] = [];

  const porVersion = new Map<string, string[]>();
  for (const m of migraciones) {
    if (!FORMATO.test(m.nombre)) problemas.push(`nombre con formato incorrecto: ${m.nombre}`);
    const lista = porVersion.get(versionDe(m.nombre)) ?? [];
    lista.push(m.nombre);
    porVersion.set(versionDe(m.nombre), lista);
  }
  for (const [version, nombres] of porVersion) {
    if (nombres.length > 1 && !excepciones.has(version)) {
      problemas.push(`versión duplicada ${version}: ${nombres.join(', ')}`);
    }
  }

  for (const m of migraciones) {
    if (!esNueva(m.nombre)) continue;
    if (!/notify\s+pgrst\s*,\s*'reload schema'/i.test(m.sql)) {
      problemas.push(`falta notify pgrst, 'reload schema': ${m.nombre}`);
    }
    for (const p of sentenciasSinDestruir(m.sql)) problemas.push(`${p}: ${m.nombre}`);
    for (const p of noRepetibles(m.sql)) problemas.push(`${p}: ${m.nombre}`);
  }

  return problemas;
}

function leerMigraciones(): Migracion[] {
  return Object.entries(ARCHIVOS_SQL).map(([ruta, sql]) => ({ nombre: ruta.split('/').pop() ?? ruta, sql }));
}

const BIEN = "create table if not exists t (id int);\nalter table t enable row level security;\nnotify pgrst, 'reload schema';";
const NUEVA = '20261241000000_ejemplo.sql';

describe('migraciones de supabase/migrations', () => {
  it('el repositorio actual cumple todas las reglas', () => {
    const migs = leerMigraciones();
    expect(migs.length).toBeGreaterThan(0);
    expect(revisar(migs)).toEqual([]);
  });

  describe('regla 1: versiones no duplicadas', () => {
    it('detecta dos archivos con la misma versión', () => {
      const problemas = revisar([
        { nombre: '20261241000000_a.sql', sql: '' },
        { nombre: '20261241000000_b.sql', sql: '' },
      ]);
      expect(problemas.some((p) => p.includes('versión duplicada 20261241000000'))).toBe(true);
    });

    it('permite un duplicado que esté en la lista de excepciones', () => {
      const migs = [
        { nombre: '20260101000000_a.sql', sql: '' },
        { nombre: '20260101000000_b.sql', sql: '' },
      ];
      expect(revisar(migs, new Set(['20260101000000']))).toEqual([]);
    });
  });

  describe('regla 2: formato del nombre', () => {
    it('rechaza un nombre sin versión de 14 dígitos', () => {
      const problemas = revisar([{ nombre: '2026_corto.sql', sql: '' }]);
      expect(problemas.some((p) => p.includes('formato incorrecto'))).toBe(true);
    });

    it('rechaza una extensión distinta de .sql', () => {
      const problemas = revisar([{ nombre: '20261241000000_a.txt', sql: '' }]);
      expect(problemas.some((p) => p.includes('formato incorrecto'))).toBe(true);
    });
  });

  describe('regla 3: recarga del esquema en migraciones nuevas', () => {
    it('una migración nueva sin recarga falla', () => {
      const problemas = revisar([{ nombre: NUEVA, sql: 'create table if not exists t (id int);' }]);
      expect(problemas.some((p) => p.includes("falta notify pgrst, 'reload schema'"))).toBe(true);
    });

    it('una migración nueva con recarga pasa', () => {
      expect(revisar([{ nombre: NUEVA, sql: BIEN }])).toEqual([]);
    });

    it('una migración anterior sin recarga se ignora', () => {
      expect(revisar([{ nombre: '20261237000000_vieja.sql', sql: 'select 1;' }])).toEqual([]);
    });
  });

  describe('regla 4: migraciones nuevas seguras y repetibles', () => {
    it.each([
      ['drop table', 'drop table t;'],
      ['drop column', 'alter table t drop column x;'],
      ['truncate', 'truncate t;'],
      ['delete from sin where', 'delete from t;'],
    ])('detecta %s', (_nombre, sql) => {
      const problemas = revisar([{ nombre: NUEVA, sql: `${sql}\nnotify pgrst, 'reload schema';` }]);
      expect(problemas.length).toBeGreaterThan(0);
    });

    it('permite delete from con where', () => {
      const problemas = revisar([{ nombre: NUEVA, sql: `delete from t where id = 1;\nnotify pgrst, 'reload schema';` }]);
      expect(problemas).toEqual([]);
    });

    it('detecta create table sin if not exists', () => {
      const problemas = revisar([{ nombre: NUEVA, sql: `create table t (id int);\nnotify pgrst, 'reload schema';` }]);
      expect(problemas.some((p) => p.includes('create table sin if not exists'))).toBe(true);
    });

    it('detecta create function sin or replace', () => {
      const problemas = revisar([
        { nombre: NUEVA, sql: `create function f() returns int as $$ select 1 $$ language sql;\nnotify pgrst, 'reload schema';` },
      ]);
      expect(problemas.some((p) => p.includes('create function sin or replace'))).toBe(true);
    });

    it('acepta create or replace function y create table if not exists', () => {
      const sql = "create or replace function f() returns int as $$ select 1 $$ language sql;\ncreate table if not exists t (id int);\nnotify pgrst, 'reload schema';";
      expect(revisar([{ nombre: NUEVA, sql }])).toEqual([]);
    });
  });
});

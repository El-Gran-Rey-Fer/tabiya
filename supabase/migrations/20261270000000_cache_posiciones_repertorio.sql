-- Estadísticas de partidas rápidas (parte 1): las posiciones de cada repertorio se guardan, no se recalculan.
-- Hasta ahora cada función de Estadísticas recorría de nuevo todas las jugadas de todos los repertorios
-- (rep_positions) y el árbol de cada uno (rep_branch_map) para cruzarlos con las partidas.
-- rep_position_cache guarda, por repertorio y posición:
--   * is_pos: la posición es origen o destino de alguna jugada (lo que devolvía rep_positions).
--   * depth y branch_epd: lo que devuelve rep_branch_map (null si no se llega desde la raíz).
--   * is_leaf: se llega desde la raíz y el libro no tiene ninguna jugada desde ella.
-- Se mantiene sola con triggers por sentencia (como los de salidas guardadas): cada cambio en las jugadas, en
-- los nombres de rama o en la raíz de un repertorio reconstruye solo los repertorios afectados.
-- Solo la escriben las funciones del servidor; cada uno lee las de los repertorios que ve.
-- Solo añade y se puede repetir (if not exists, or replace, drop trigger if exists).

create table if not exists public.rep_position_cache (
  repertoire_id uuid not null references public.repertoires on delete cascade,
  epd           text not null,
  is_pos        boolean not null default true,
  depth         integer,
  branch_epd    text,
  is_leaf       boolean not null default false,
  primary key (repertoire_id, epd)
);
create index if not exists rep_position_cache_epd_idx on public.rep_position_cache (epd);

alter table public.rep_position_cache enable row level security;
-- Subconsulta sin correlación: se resuelve una vez (los repertorios que ve el usuario), no fila a fila.
drop policy if exists "ver posiciones de mis repertorios" on public.rep_position_cache;
create policy "ver posiciones de mis repertorios" on public.rep_position_cache for select to authenticated
  using (repertoire_id in (select r.id from public.repertoires r));
revoke all on public.rep_position_cache from anon;
grant select on public.rep_position_cache to authenticated;

-- Reconstruye las filas de un repertorio. Usa rep_branch_map, la misma función de siempre, para que
-- profundidad y rama salgan idénticas. Idempotente.
create or replace function public.rep_cache_rebuild(p_rep uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('rep_cache:' || p_rep::text, 0));
  delete from public.rep_position_cache where repertoire_id = p_rep;
  if not exists (select 1 from public.repertoires r where r.id = p_rep) then
    return;
  end if;
  insert into public.rep_position_cache (repertoire_id, epd, is_pos, depth, branch_epd, is_leaf)
  select p_rep, coalesce(e.epd, b.epd), e.epd is not null, b.depth, b.branch_epd,
         b.epd is not null
           and not exists (select 1 from public.repertoire_moves x where x.repertoire_id = p_rep and x.from_epd = b.epd)
    from (select m.from_epd as epd from public.repertoire_moves m where m.repertoire_id = p_rep
          union
          select m.to_epd from public.repertoire_moves m where m.repertoire_id = p_rep) e
    full join public.rep_branch_map(p_rep) b on b.epd = e.epd;
end $$;
revoke execute on function public.rep_cache_rebuild(uuid) from public, anon, authenticated;

create or replace function public.trg_repcache_reps() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select distinct c.repertoire_id from changed c loop
    perform public.rep_cache_rebuild(v);
  end loop;
  return null;
end $$;
revoke execute on function public.trg_repcache_reps() from public, anon, authenticated;

-- Update de jugadas: solo si cambia repertorio o posiciones (comparando el conjunto de antes y de después).
create or replace function public.trg_repcache_moves_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select distinct d.repertoire_id from (
    (select repertoire_id, from_epd, to_epd from changed except all select repertoire_id, from_epd, to_epd from old_changed)
    union all
    (select repertoire_id, from_epd, to_epd from old_changed except all select repertoire_id, from_epd, to_epd from changed)) d loop
    perform public.rep_cache_rebuild(v);
  end loop;
  return null;
end $$;
revoke execute on function public.trg_repcache_moves_update() from public, anon, authenticated;

create or replace function public.trg_repcache_names_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select distinct d.repertoire_id from (
    (select repertoire_id, epd from changed except all select repertoire_id, epd from old_changed)
    union all
    (select repertoire_id, epd from old_changed except all select repertoire_id, epd from changed)) d loop
    perform public.rep_cache_rebuild(v);
  end loop;
  return null;
end $$;
revoke execute on function public.trg_repcache_names_update() from public, anon, authenticated;

-- Cambia la raíz de un repertorio: cambia lo que se alcanza desde ella.
create or replace function public.trg_repcache_root() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  for v in select c.id from changed c join old_changed o on o.id = c.id where c.root_epd is distinct from o.root_epd loop
    perform public.rep_cache_rebuild(v);
  end loop;
  return null;
end $$;
revoke execute on function public.trg_repcache_root() from public, anon, authenticated;

drop trigger if exists repcache_moves_insert on public.repertoire_moves;
create trigger repcache_moves_insert after insert on public.repertoire_moves
  referencing new table as changed for each statement execute function public.trg_repcache_reps();
drop trigger if exists repcache_moves_delete on public.repertoire_moves;
create trigger repcache_moves_delete after delete on public.repertoire_moves
  referencing old table as changed for each statement execute function public.trg_repcache_reps();
drop trigger if exists repcache_moves_update on public.repertoire_moves;
create trigger repcache_moves_update after update on public.repertoire_moves
  referencing old table as old_changed new table as changed for each statement execute function public.trg_repcache_moves_update();

drop trigger if exists repcache_names_insert on public.branch_names;
create trigger repcache_names_insert after insert on public.branch_names
  referencing new table as changed for each statement execute function public.trg_repcache_reps();
drop trigger if exists repcache_names_delete on public.branch_names;
create trigger repcache_names_delete after delete on public.branch_names
  referencing old table as changed for each statement execute function public.trg_repcache_reps();
drop trigger if exists repcache_names_update on public.branch_names;
create trigger repcache_names_update after update on public.branch_names
  referencing old table as old_changed new table as changed for each statement execute function public.trg_repcache_names_update();

drop trigger if exists repcache_root_update on public.repertoires;
create trigger repcache_root_update after update on public.repertoires
  referencing old table as old_changed new table as changed for each statement execute function public.trg_repcache_root();

-- Datos que ya existen: los repertorios con jugadas y sin filas guardadas (repetible: no toca los ya hechos).
do $$
declare v uuid;
begin
  for v in select r.id from public.repertoires r
            where exists (select 1 from public.repertoire_moves m where m.repertoire_id = r.id)
              and not exists (select 1 from public.rep_position_cache c where c.repertoire_id = r.id) loop
    perform public.rep_cache_rebuild(v);
  end loop;
end $$;

analyze public.rep_position_cache;

notify pgrst, 'reload schema';

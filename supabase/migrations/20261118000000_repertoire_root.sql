-- Posición inicial de cada repertorio (EPD). Normalmente es la de salida,
-- pero un PGN puede empezar desde otra posición con la etiqueta FEN.
alter table public.repertoires
  add column root_epd text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';

-- Mantiene updated_at al día para ordenar la lista por "último cambio".
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger repertoires_touch before update on public.repertoires
for each row execute function public.touch_updated_at();

revoke execute on function public.touch_updated_at() from anon, authenticated, public;

-- Cambiar el color de un repertorio.
-- Al cambiar el color, las jugadas que eran del dueño pasan a ser del rival y
-- al revés, así que hay que recalcular "ours" en todas. Se hace en una sola
-- transacción para que nunca quede a medias.
-- security invoker: se aplica la RLS de quien llama (propietario o editor).

create function public.set_repertoire_color(rep uuid, new_color text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new_color not in ('white', 'black') then
    raise exception 'Color no válido: %', new_color;
  end if;
  update public.repertoires set color = new_color where id = rep;
  if not found then
    raise exception 'No existe el repertorio o no puedes editarlo';
  end if;
  -- El EPD lleva en su segundo campo a quién le toca mover ("w" o "b").
  update public.repertoire_moves
     set ours = split_part(from_epd, ' ', 2) = left(new_color, 1)
   where repertoire_id = rep;
end;
$$;

revoke execute on function public.set_repertoire_color(uuid, text) from public, anon;
grant execute on function public.set_repertoire_color(uuid, text) to authenticated;

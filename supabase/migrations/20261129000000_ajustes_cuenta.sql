-- Ajustes de cada usuario en su cuenta, no en el dispositivo: notación, nivel
-- de Lichess, estudio, etc. Así se eligen una vez y valen en el móvil y en el
-- ordenador. Cada ajuste es una clave con su valor tal cual lo guarda la app.
create table public.user_settings (
  user_id    uuid primary key default auth.uid() references auth.users on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_settings enable row level security;
create policy "mis ajustes" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on public.user_settings to authenticated;

-- Cambia un ajuste sin pisar los demás (otro dispositivo puede haber cambiado otro a la vez).
create function public.set_user_setting(p_key text, p_value text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.user_settings as s (data, updated_at)
  values (jsonb_build_object(p_key, p_value), now())
  on conflict (user_id) do update
     set data = s.data || jsonb_build_object(p_key, p_value), updated_at = now();
$$;
revoke execute on function public.set_user_setting(text, text) from public, anon;
grant execute on function public.set_user_setting(text, text) to authenticated;

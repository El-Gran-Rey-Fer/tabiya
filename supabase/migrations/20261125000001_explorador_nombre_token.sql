-- El token de Lichess puede estar guardado en el Vault como lichess_token o
-- como lichess-token (así se guardó en los dos proyectos): se aceptan ambos.

create or replace function public.explorer_fetch(p_epd text, p_ratings integer[], p_speeds text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket text;
  v_cached jsonb;
  v_token text;
  v_res extensions.http_response;
  v_body jsonb;
  v_data jsonb;
begin
  -- Solo posiciones bien formadas y niveles y ritmos del explorador.
  if p_epd !~ '^[pnbrqkPNBRQK1-8/]{15,90} [wb] (-|[KQkq]{1,4}) (-|[a-h][36])$' then
    raise exception 'Posición no válida';
  end if;
  if not (p_ratings <@ array[0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500]) or cardinality(p_ratings) = 0 then
    raise exception 'Niveles no válidos';
  end if;
  if not (p_speeds <@ array['ultraBullet', 'bullet', 'blitz', 'rapid', 'classical', 'correspondence']) or cardinality(p_speeds) = 0 then
    raise exception 'Ritmos no válidos';
  end if;
  v_bucket := array_to_string(array(select unnest(p_ratings) order by 1), ',') || '|' || array_to_string(array(select unnest(p_speeds) order by 1), ',');

  select data into v_cached from public.explorer_cache
   where epd = p_epd and bucket = v_bucket and fetched_at > now() - interval '180 days';
  if v_cached is not null then return v_cached; end if;

  select decrypted_secret into v_token from vault.decrypted_secrets
   where name in ('lichess_token', 'lichess-token') order by name = 'lichess_token' desc limit 1;
  if v_token is null then return jsonb_build_object('error', 'sin_token'); end if;

  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '6000');
  v_res := extensions.http((
    'GET',
    'https://explorer.lichess.ovh/lichess?variant=standard&moves=15&topGames=0&recentGames=0'
      || '&fen=' || extensions.urlencode(p_epd || ' 0 1')
      || '&ratings=' || array_to_string(p_ratings, ',')
      || '&speeds=' || array_to_string(p_speeds, ','),
    array[extensions.http_header('Authorization', 'Bearer ' || v_token)],
    null, null
  )::extensions.http_request);

  if v_res.status = 429 then return jsonb_build_object('error', 'rate'); end if;
  if v_res.status <> 200 then return jsonb_build_object('error', 'lichess', 'status', v_res.status); end if;

  v_body := v_res.content::jsonb;
  v_data := jsonb_build_object(
    'total', coalesce((v_body->>'white')::bigint, 0) + coalesce((v_body->>'draws')::bigint, 0) + coalesce((v_body->>'black')::bigint, 0),
    'moves', coalesce((
      select jsonb_agg(jsonb_build_object(
               'uci', m->>'uci', 'san', m->>'san',
               'n', coalesce((m->>'white')::bigint, 0) + coalesce((m->>'draws')::bigint, 0) + coalesce((m->>'black')::bigint, 0)))
        from jsonb_array_elements(v_body->'moves') m
    ), '[]'::jsonb)
  );
  insert into public.explorer_cache (epd, bucket, data) values (p_epd, v_bucket, v_data)
  on conflict (epd, bucket) do update set data = excluded.data, fetched_at = now();
  return v_data;
end;
$$;

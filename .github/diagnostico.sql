set default_transaction_read_only = on;
-- Usuarios registrados y actividad. Solo lectura.
do $$ declare a int; b int; c int; d int; e int; begin
  select count(*) into a from auth.users;
  select count(*) into b from auth.users where created_at > now() - interval '7 days';
  select count(*) into c from auth.users where last_sign_in_at > now() - interval '7 days';
  select count(distinct user_id) into d from public.review_log where reviewed_at > now() - interval '7 days';
  select count(distinct user_id) into e from public.review_log;
  raise notice 'U registrados=% altas_7d=% con_acceso_7d=% estudian_7d=% han_estudiado_alguna_vez=%', a, b, c, d, e;
end $$;

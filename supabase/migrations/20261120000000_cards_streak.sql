-- Aciertos seguidos de cada tarjeta, para mostrar la racha de cada posición.
alter table public.cards add column streak integer not null default 0;

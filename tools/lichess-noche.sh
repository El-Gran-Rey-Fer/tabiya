#!/usr/bin/env bash
# Descarga de madrugada los datos de Lichess que faltan (ver lichess-pendientes.sql),
# de uno en uno como pide Lichess, con la misma función que usa la app
# (explorer_fetch: guarda en la caché común). Si Lichess dice "más despacio",
# espera un minuto. Se para a las MAX_MINUTOS para no comerse la noche.
# Uso: URL=postgres://... ./tools/lichess-noche.sh   (PGPASSWORD en el entorno)
set -euo pipefail
LIMITE=${LIMITE:-100000}
MAX_MINUTOS=${MAX_MINUTOS:-330}
fin=$(( $(date +%s) + MAX_MINUTOS * 60 ))

psql "$URL" -v ON_ERROR_STOP=1 -v limite="$LIMITE" -v prueba="${PRUEBA:-0}" -At -F $'\t' -f "$(dirname "$0")/lichess-pendientes.sql" > pendientes.tsv
total=$(wc -l < pendientes.tsv)
echo "Pendientes: $total"
hechas=0; errores=0; esperas=0
while IFS=$'\t' read -r epd r s; do
  [ "$(date +%s)" -ge "$fin" ] && { echo "Tiempo agotado"; break; }
  for intento in 1 2 3; do
    # Por la entrada estándar: con -c, psql no sustituye las variables (:'epd').
    res=$(psql "$URL" -At -v epd="$epd" -v r="$r" -v s="$s" 2>&1 \
      <<< "select public.explorer_fetch(:'epd', :'r'::int[], :'s'::text[])::text;") || res="error: $res"
    case "$res" in
      *'"error": "rate"'*) esperas=$((esperas + 1)); sleep 60 ;;
      *'"error": "sin_token"'*) echo "::error::Falta el token de Lichess en el Vault"; exit 1 ;;
      *error*) errores=$((errores + 1)); [ "$errores" -le 3 ] && echo "Error en $epd: $res"; break ;;
      *) hechas=$((hechas + 1)); break ;;
    esac
  done
  if [ $((hechas % 200)) -eq 0 ] && [ "$hechas" -gt 0 ]; then echo "Llevamos $hechas de $total"; fi
  sleep 0.3
done < pendientes.tsv
echo "::notice::Lichess: $hechas posiciones descargadas de $total pendientes ($errores errores, $esperas esperas por límite)"

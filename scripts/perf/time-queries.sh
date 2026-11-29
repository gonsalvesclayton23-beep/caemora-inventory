#!/usr/bin/env bash
# NFR-07 AC6: times each screen query on a copy of the live data, signed in as an admin. Fails if one takes 100 ms or more.
set -euo pipefail
DB=${1:-caemora_live}
PSQL="psql -h /tmp -p ${TEST_PGPORT:-54329} -U postgres -d $DB -v ON_ERROR_STOP=1 -q -At"
ADMIN=00000000-0000-0000-0000-0000000000ad
$PSQL -c "insert into auth.users (id, email) values ('$ADMIN', 'speed-check@example.test') on conflict do nothing" \
      -c "update profiles set role = 'admin', active = true where id = '$ADMIN'" >/dev/null
slow=0
while IFS= read -r q; do
  [[ -z "$q" || "$q" == --* ]] && continue
  ms=$($PSQL -c "set role authenticated" -c "select set_config('request.jwt.claim.sub', '$ADMIN', false)" -c "\timing on" -c "$q" 2>&1 \
       | grep -o 'Time: [0-9.]*' | tail -1 | cut -d' ' -f2)
  printf '%8s ms  %s\n' "$ms" "${q:0:110}"
  if awk "BEGIN{exit !($ms >= 100)}"; then slow=1; fi
done < "$(dirname "$0")/dashboard-queries.sql"
$PSQL -c "delete from profiles where id = '$ADMIN'" -c "delete from auth.users where id = '$ADMIN'" >/dev/null 2>&1 || true
[ $slow = 0 ] && echo "NFR-07 AC6: every query under 100 ms" || { echo "NFR-07 AC6: a query took 100 ms or more"; exit 1; }

#!/usr/bin/env bash
# API smoke test through the frontend's /api proxy.
#   usage: scripts/smoke-test.sh http://host:port
# Uses the demo accounts (DEMO_*_PASSWORD env vars, defaults match .env.example).
set -euo pipefail
BASE=${1:-http://localhost:8080}
PP=${DEMO_PATIENT_PASSWORD:-Patient@12345}
DP=${DEMO_DOCTOR_PASSWORD:-Doctor@12345}
AP=${DEMO_ADMIN_PASSWORD:-Admin@12345}
fail() { echo "FAIL: $*" >&2; exit 1; }
login() { curl -sf "$BASE/api/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" | jq -r .token; }

curl -sf "$BASE/healthz" >/dev/null || fail "frontend not healthy"
PT=$(login patient@clinicflow.local "$PP"); [ -n "$PT" ] && [ "$PT" != null ] || fail "patient login"
DOC=$(curl -sf "$BASE/api/doctors?specialty=Dentistry" | jq '.doctors[0].id')
[ "$DOC" != null ] || fail "no dentist found"

# find the first free slot in the next 14 days
SLOT=""
for i in $(seq 1 15); do
  D=$(date -d "+$i day" +%F)
  SLOT=$(curl -sf "$BASE/api/doctors/$DOC/slots?date=$D" | jq -r '[.slots[] | select(.available)][0].start // empty')
  [ -n "$SLOT" ] && break
done
[ -n "$SLOT" ] || fail "no free slot"

BOOK=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/appointments" -H "Authorization: Bearer $PT" \
  -H 'Content-Type: application/json' -d "{\"doctorId\":$DOC,\"startAt\":\"$SLOT\",\"reason\":\"smoke test\"}")
[ "$BOOK" = 201 ] || fail "booking returned $BOOK"
AGAIN=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/appointments" -H "Authorization: Bearer $PT" \
  -H 'Content-Type: application/json' -d "{\"doctorId\":$DOC,\"startAt\":\"$SLOT\"}")
[ "$AGAIN" = 409 ] || fail "double booking returned $AGAIN (expected 409)"

APPT=$(curl -sf "$BASE/api/appointments/mine" -H "Authorization: Bearer $PT" | jq --arg s "$SLOT" '[.upcoming[] | select(.start_at==$s)][0].id')
[ "$APPT" != null ] || fail "booking not listed"

DT=$(login hina.shah@clinicflow.local "$DP")
N=$(curl -sf "$BASE/api/doctor/schedule?date=${SLOT:0:10}" -H "Authorization: Bearer $DT" | jq '.appointments | length')
[ "$N" -ge 1 ] || fail "doctor schedule empty"

AT=$(login admin@clinicflow.local "$AP")
curl -sf "$BASE/api/admin/stats" -H "Authorization: Bearer $AT" | jq -e '.totals.doctors >= 5' >/dev/null || fail "admin stats"

C=$(curl -s -o /dev/null -w '%{http_code}' -X PATCH "$BASE/api/appointments/$APPT/cancel" -H "Authorization: Bearer $PT")
[ "$C" = 200 ] || fail "cancel returned $C"
echo "SMOKE TEST PASSED (booked + cancelled $SLOT with doctor $DOC)"

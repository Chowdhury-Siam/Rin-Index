#!/usr/bin/env bash
# Linux / Colab example. Requires curl, jq, GNU coreutils. Rerun to resume.
set -euo pipefail
umask 077
: "${API_TOKEN:?Set API_TOKEN in the environment}"
: "${1:?Usage: upload-curl.sh HTTPS_ORIGIN FILE [DESTINATION] [DRIVE] [STATE]}"
: "${2:?Provide the source file}"
BASE=${1%/}
[[ "$BASE" =~ ^https://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || { echo 'Use an HTTPS origin without a path' >&2; exit 1; }
FILE=$(realpath -- "$2")
DEST=${3:-/}
DRIVE=${4:-0}
[[ "$DRIVE" =~ ^[0-9]+$ ]] || { echo 'Invalid drive index' >&2; exit 1; }
STATE=${5:-"$FILE.rin-curl.json"}
[[ $(realpath -m -- "$STATE") != "$FILE" ]] || { echo 'State must not be source file' >&2; exit 1; }
TOTAL=$(stat -c %s -- "$FILE")
MTIME=$(stat -c %y -- "$FILE")
CHUNK=$((64 * 1024 * 1024))
ALIGN=$((256 * 1024))
TMP=$(mktemp -d)
trap 'rm -rf -- "$TMP"' EXIT
printf 'Authorization: Bearer %s\n' "$API_TOKEN" > "$TMP/headers"
IDENTITY=$(jq -cn --arg url "$BASE" --arg file "$FILE" --arg path "$DEST" --arg drive "$DRIVE" --arg mtime "$MTIME" --argjson size "$TOTAL" '{url:$url,file:$file,path:$path,drive:$drive,mtime:$mtime,size:$size}')

# Never use -L: HTTP 308 here means resume incomplete, not a redirect.
call() {
  local method=$1 endpoint=$2
  shift 2
  CODE=$(curl -sS --connect-timeout 20 --max-time 600 \
    --header "@$TMP/headers" --request "$method" \
    --output "$TMP/body" --write-out '%{http_code}' \
    "$BASE/api/uploads/$endpoint?drive=$DRIVE" "$@") || CODE=000
}
retryable() { [[ "$CODE" == 000 || "$CODE" == 408 || "$CODE" == 429 || "$CODE" == 5?? ]]; }
fail() { echo "$*; resume state retained if created" >&2; exit 1; }
if [[ -e "$STATE" ]]; then
  jq -e --argjson identity "$IDENTITY" '.identity == $identity' "$STATE" >/dev/null || fail 'Resume state does not match file or destination'
  SESSION=$(jq -er '.token' "$STATE")
else
  jq -cn --arg name "$(basename -- "$FILE")" --arg path "$DEST" --argjson size "$TOTAL" '{name:$name,path:$path,size:$size,type:"application/octet-stream"}' > "$TMP/init"
  call POST session -H 'Content-Type: application/json' --data-binary "@$TMP/init"
  [[ "$CODE" == 200 ]] || fail "Could not create session (HTTP $CODE)"
  jq -e --argjson size "$TOTAL" --argjson chunk "$CHUNK" '.total == $size and .maxChunk >= $chunk' "$TMP/body" >/dev/null || fail 'Unexpected session limits'
  SESSION=$(jq -er '.token' "$TMP/body")
  # The session token is stored privately; the API_TOKEN is never saved here.
  NEW_STATE=$(mktemp -- "$STATE.XXXXXX")
  jq -cn --argjson identity "$IDENTITY" --arg token "$SESSION" '{identity:$identity,token:$token}' > "$NEW_STATE"
  mv -- "$NEW_STATE" "$STATE"
fi
printf 'X-Upload-Token: %s\n' "$SESSION" >> "$TMP/headers"
parse() {
  [[ "$CODE" == 308 || "$CODE" == 200 || "$CODE" == 201 ]] || fail "HTTP $CODE"
  OFFSET=$(jq -er '.committed | select(type=="number" and . == floor)' "$TMP/body") || fail 'Invalid offset'
  DONE=$(jq -r '.done' "$TMP/body")
  [[ "$OFFSET" =~ ^[0-9]+$ ]] && (( OFFSET <= TOTAL )) || fail 'Invalid offset'
  if [[ "$CODE" == 308 ]]; then
    [[ "$DONE" == false ]] && (( OFFSET % ALIGN == 0 && (OFFSET < TOTAL || TOTAL == 0) )) || fail 'Invalid or unaligned status'
  else
    [[ "$DONE" == true ]] && (( OFFSET == TOTAL )) || fail 'Invalid completion response'
  fi
}
status() {
  local attempt
  for attempt in 1 2 3 4 5 6; do
    call GET status
    if ! retryable; then parse; return; fi
    sleep "$((attempt * 2))"
  done
  fail 'Status retry limit exceeded'
}
status
STALLED=0
while [[ "$DONE" != true ]]; do
  [[ $(stat -c %s -- "$FILE") == "$TOTAL" && $(stat -c %y -- "$FILE") == "$MTIME" ]] || fail 'Source file changed'
  START=$OFFSET
  LENGTH=$((TOTAL - START))
  if (( LENGTH > CHUNK )); then LENGTH=$CHUNK; fi
  if (( TOTAL == 0 )); then RANGE='bytes */0'; else RANGE="bytes $START-$((START + LENGTH - 1))/$TOTAL"; fi
  dd if="$FILE" of="$TMP/chunk" iflag=skip_bytes,count_bytes skip="$START" count="$LENGTH" bs=1M status=none
  [[ $(stat -c %s "$TMP/chunk") == "$LENGTH" ]] || fail 'Source file changed'
  call PUT chunk -H 'Content-Type: application/octet-stream' -H "Content-Length: $LENGTH" -H "Content-Range: $RANGE" --data-binary "@$TMP/chunk"
  # Reconcile with Drive before resending any bytes after a lost response.
  if retryable; then status; else parse; fi
  if [[ "$DONE" != true ]] && (( OFFSET <= START )); then
    STALLED=$((STALLED + 1))
    (( STALLED < 6 )) || fail 'No upload progress'
    sleep "$((STALLED * 2))"
  else STALLED=0; fi
  echo "$OFFSET/$TOTAL bytes" >&2
done
jq . "$TMP/body"
rm -- "$STATE"

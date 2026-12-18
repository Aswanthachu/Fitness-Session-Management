#!/usr/bin/env bash
set -euo pipefail

: "${RENDER_API_KEY:?Set RENDER_API_KEY}"
: "${RENDER_API_SERVICE_ID:?Set RENDER_API_SERVICE_ID}"
: "${RENDER_WEB_SERVICE_ID:?Set RENDER_WEB_SERVICE_ID}"
: "${RENDER_API_URL:?Set RENDER_API_URL}"
: "${RENDER_WEB_URL:?Set RENDER_WEB_URL}"
: "${GITHUB_SHA:?Set GITHUB_SHA}"
[[ $RENDER_API_URL == https://* && $RENDER_WEB_URL == https://* && $GITHUB_SHA =~ ^[a-f0-9]{40}$ ]]

headers=(-H "Authorization: Bearer $RENDER_API_KEY" -H 'Accept: application/json')

release_service() {
  local service_id=$1 endpoint deploy_id status attempt
  endpoint="https://api.render.com/v1/services/$service_id/deploys"
  deploy_id=$(curl --fail --silent --show-error --max-time 30 "${headers[@]}" \
    -H 'Content-Type: application/json' \
    --data "$(jq -nc --arg sha "$GITHUB_SHA" '{commitId: $sha}')" "$endpoint" | jq -er '.id')

  for ((attempt = 0; attempt < 72; attempt++)); do
    status=$(curl --fail --silent --show-error --max-time 15 --retry 2 "${headers[@]}" \
      "$endpoint/$deploy_id" | jq -er '.status')
    case "$status" in
      live) echo "Render $service_id deploy $deploy_id is live."; return ;;
      *_failed|canceled|cancelled|deactivated)
        echo "Render $service_id deploy $deploy_id ended with status: $status." >&2
        return 1
        ;;
    esac
    sleep 10
  done
  echo "Timed out waiting for $service_id deploy $deploy_id. Check the Render dashboard." >&2
  return 1
}

release_service "$RENDER_API_SERVICE_ID"
curl --fail --silent --show-error --max-time 90 --retry 2 --retry-all-errors \
  "${RENDER_API_URL%/}/health" | jq -e '.status == "ok"' >/dev/null

release_service "$RENDER_WEB_SERVICE_ID"
curl --fail --silent --show-error --max-time 90 --retry 2 --retry-all-errors \
  "${RENDER_WEB_URL%/}/" >/dev/null
# Deployment can take long enough for the free API service to sleep again.
curl --fail --silent --show-error --max-time 90 --retry 2 --retry-all-errors \
  "${RENDER_API_URL%/}/health" | jq -e '.status == "ok"' >/dev/null
curl --silent --show-error --max-time 15 "${RENDER_WEB_URL%/}/api/auth/me" \
  | jq -e '.error.code == "AUTH_REQUIRED"' >/dev/null

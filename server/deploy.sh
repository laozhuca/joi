#!/usr/bin/env bash
# Deploys Joi's reply server to Cloud Run and prints its URL.
#
#   PROJECT=your-project server/deploy.sh
#
# The first run asks for an OpenRouter key and stores it in Secret Manager as
# JOI_OPENROUTER_KEY. Give it a key of its own with a credit limit in
# OpenRouter: the server is public, and that limit is the final cap on spend.
#
# It also asks once for a Fish Audio API key (JOI_FISH_KEY) for Joi's voice;
# press Enter to skip, and the page uses its own voices. FISH_VOICE picks the
# voice (a Fish Audio voice id) and FISH_MODEL the model (default s3-pro-free).
#
# Google sign-in (accounts.py) uses Firebase Auth and Firestore in this same
# project: add Firebase to the project and turn on the Google provider in the
# Firebase console first. This script makes Joi's own Firestore database
# (FIRESTORE_DATABASE, default "joi-chat"; FIRESTORE_LOCATION, default nam5) if there
# is none, apart from the project's (default) database, and lets the service use it.
set -euo pipefail

PROJECT="${PROJECT:?Set PROJECT to the Google Cloud project to deploy to}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-joi-oracle}"
SECRET="${SECRET:-JOI_OPENROUTER_KEY}"
FISH_SECRET="${FISH_SECRET:-JOI_FISH_KEY}"
FISH_VOICE="${FISH_VOICE:-df5c6c19dca944918dcbd6f1368fd02f}"
FISH_MODEL="${FISH_MODEL:-s3-pro-free}"
ORIGINS="${ALLOWED_ORIGINS:-https://laozhuca.github.io}"
HERE="$(cd "$(dirname "$0")" && pwd)"
# On GitHub Actions (CI=true, see .github/workflows/deploy-server.yml) the one-time
# setup below is skipped: it needs owner rights, and it was done by the first run
# from Cloud Shell. Only the build and deploy run there.
SETUP=true; [ "${CI:-}" = true ] && SETUP=false

if ${SETUP}; then
gcloud services enable run.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com \
  firestore.googleapis.com --project="${PROJECT}" --quiet

DATABASE="${FIRESTORE_DATABASE:-joi-chat}"
if ! gcloud firestore databases describe --database="${DATABASE}" --project="${PROJECT}" >/dev/null 2>&1; then
  gcloud firestore databases create --database="${DATABASE}" --location="${FIRESTORE_LOCATION:-nam5}" \
    --type=firestore-native --project="${PROJECT}" --quiet
fi

if ! gcloud secrets describe "${SECRET}" --project="${PROJECT}" >/dev/null 2>&1; then
  read -rsp "OpenRouter API key for Joi: " key; echo
  printf '%s' "${key}" | gcloud secrets create "${SECRET}" --project="${PROJECT}" --data-file=- --quiet
fi

if ! gcloud secrets describe "${FISH_SECRET}" --project="${PROJECT}" >/dev/null 2>&1; then
  read -rsp "Fish Audio API key for Joi's voice (Enter to skip): " key; echo
  if [ -n "${key}" ]; then
    printf '%s' "${key}" | gcloud secrets create "${FISH_SECRET}" --project="${PROJECT}" --data-file=- --quiet
  fi
fi
fi
secrets="OPENROUTER_API_KEY=${SECRET}:latest"

# Cloud Run runs as the project's default compute account unless told otherwise.
number="${PROJECT_NUMBER:-$(gcloud projects describe "${PROJECT}" --format='value(projectNumber)')}"
for s in "${SECRET}" "${FISH_SECRET}"; do
  gcloud secrets describe "${s}" --project="${PROJECT}" >/dev/null 2>&1 || continue
  ${SETUP} && gcloud secrets add-iam-policy-binding "${s}" --project="${PROJECT}" --quiet \
    --member="serviceAccount:${number}-compute@developer.gserviceaccount.com" \
    --role=roles/secretmanager.secretAccessor >/dev/null
  [ "${s}" = "${FISH_SECRET}" ] && secrets="${secrets},FISH_API_KEY=${FISH_SECRET}:latest"
done

# Signed-in visitors' chats live in Firestore.
if ${SETUP}; then
gcloud projects add-iam-policy-binding "${PROJECT}" --quiet --condition=None \
  --member="serviceAccount:${number}-compute@developer.gserviceaccount.com" \
  --role=roles/datastore.user >/dev/null
fi

# The voice comes from server/voice.txt on GitHub (see joi.py); an old SYSTEM_PROMPT
# setting on the service is removed, as it is no longer read. One instance, so the in-memory limits count every request. It scales to zero
# when idle; the page wakes it on open, and the CPU boost speeds up starting.
gcloud run deploy "${SERVICE}" --project="${PROJECT}" --region="${REGION}" --quiet \
  --source="${HERE}" --allow-unauthenticated \
  --max-instances=1 --concurrency=40 --cpu=1 --memory=512Mi --timeout=100 --cpu-boost \
  --set-secrets="${secrets}" \
  --update-env-vars="^@^ALLOWED_ORIGINS=${ORIGINS}@FIREBASE_PROJECT=${PROJECT}@FIRESTORE_DATABASE=${FIRESTORE_DATABASE:-joi-chat}@FISH_VOICE=${FISH_VOICE}@FISH_MODEL=${FISH_MODEL}" \
  --remove-env-vars=SYSTEM_PROMPT

url="$(gcloud run services describe "${SERVICE}" --project="${PROJECT}" --region="${REGION}" --format='value(status.url)')"
echo "Reply server: ${url}/reply"

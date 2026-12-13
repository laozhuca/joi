#!/usr/bin/env bash
# Deploys Joi's reply server to Cloud Run and prints its URL.
#
#   PROJECT=your-project server/deploy.sh
#
# The first run asks for an OpenRouter key and stores it in Secret Manager as
# JOI_OPENROUTER_KEY. Give it a key of its own with a credit limit in
# OpenRouter: the server is public, and that limit is the final cap on spend.
set -euo pipefail

PROJECT="${PROJECT:?Set PROJECT to the Google Cloud project to deploy to}"
REGION="${REGION:-us-central1}"
SERVICE="${SERVICE:-joi-oracle}"
SECRET="${SECRET:-JOI_OPENROUTER_KEY}"
ORIGINS="${ALLOWED_ORIGINS:-https://laozhuca.github.io}"
HERE="$(cd "$(dirname "$0")" && pwd)"

gcloud services enable run.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com \
  --project="${PROJECT}" --quiet

if ! gcloud secrets describe "${SECRET}" --project="${PROJECT}" >/dev/null 2>&1; then
  read -rsp "OpenRouter API key for Joi: " key; echo
  printf '%s' "${key}" | gcloud secrets create "${SECRET}" --project="${PROJECT}" --data-file=- --quiet
fi

# Cloud Run runs as the project's default compute account unless told otherwise.
number="$(gcloud projects describe "${PROJECT}" --format='value(projectNumber)')"
gcloud secrets add-iam-policy-binding "${SECRET}" --project="${PROJECT}" --quiet \
  --member="serviceAccount:${number}-compute@developer.gserviceaccount.com" \
  --role=roles/secretmanager.secretAccessor >/dev/null

# The voice comes from server/voice.txt on GitHub (see joi.py); an old SYSTEM_PROMPT
# setting on the service is removed, as it is no longer read. One instance, so the in-memory limits count every request. It scales to zero
# when idle; the page wakes it on open, and the CPU boost speeds up starting.
gcloud run deploy "${SERVICE}" --project="${PROJECT}" --region="${REGION}" --quiet \
  --source="${HERE}" --allow-unauthenticated \
  --max-instances=1 --concurrency=40 --cpu=1 --memory=256Mi --timeout=30 --cpu-boost \
  --set-secrets="OPENROUTER_API_KEY=${SECRET}:latest" \
  --update-env-vars="^@^ALLOWED_ORIGINS=${ORIGINS}" \
  --remove-env-vars=SYSTEM_PROMPT

url="$(gcloud run services describe "${SERVICE}" --project="${PROJECT}" --region="${REGION}" --format='value(status.url)')"
echo "Reply server: ${url}/reply"

#!/usr/bin/env bash
# One-time setup so GitHub deploys the reply server by itself
# (.github/workflows/deploy-server.yml): run it once in Cloud Shell.
#
#   PROJECT=your-project server/setup-cicd.sh
#
# GitHub signs in with Workload Identity Federation: no key is made or stored.
# Only workflows from the laozhuca/joi repository can sign in, as the
# joi-deployer service account, which may only build and deploy Cloud Run.
set -euo pipefail

PROJECT="${PROJECT:?Set PROJECT to the Google Cloud project the server runs in}"
REPO="${REPO:-laozhuca/joi}"
POOL=github PROVIDER=joi-repo SA=joi-deployer
number="$(gcloud projects describe "${PROJECT}" --format='value(projectNumber)')"
email="${SA}@${PROJECT}.iam.gserviceaccount.com"

gcloud services enable iamcredentials.googleapis.com sts.googleapis.com --project="${PROJECT}" --quiet

gcloud iam service-accounts describe "${email}" --project="${PROJECT}" >/dev/null 2>&1 ||
  gcloud iam service-accounts create "${SA}" --project="${PROJECT}" --display-name="Joi server deploys from GitHub"

# What a deploy from source needs: Cloud Run, the build, its upload bucket and image
# registry, reading which secrets exist, and running as the service's own account.
for role in run.admin cloudbuild.builds.editor storage.admin artifactregistry.writer \
            serviceusage.serviceUsageConsumer secretmanager.viewer logging.viewer; do
  gcloud projects add-iam-policy-binding "${PROJECT}" --quiet --condition=None \
    --member="serviceAccount:${email}" --role="roles/${role}" >/dev/null
done
gcloud iam service-accounts add-iam-policy-binding "${number}-compute@developer.gserviceaccount.com" \
  --project="${PROJECT}" --quiet --member="serviceAccount:${email}" --role=roles/iam.serviceAccountUser >/dev/null

gcloud iam workload-identity-pools describe "${POOL}" --project="${PROJECT}" --location=global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create "${POOL}" --project="${PROJECT}" --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers describe "${PROVIDER}" --project="${PROJECT}" --location=global \
  --workload-identity-pool="${POOL}" >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc "${PROVIDER}" --project="${PROJECT}" --location=global \
    --workload-identity-pool="${POOL}" --display-name="laozhuca/joi" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository == '${REPO}' && assertion.ref == 'refs/heads/main'"

# Only that repository's main branch may act as the deployer.
gcloud iam service-accounts add-iam-policy-binding "${email}" --project="${PROJECT}" --quiet \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/${number}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" >/dev/null

echo
echo "Done. Tell Claude (or set these as repository variables in GitHub → Settings → Secrets and variables → Actions → Variables):"
echo "  GCP_PROJECT=${PROJECT}"
echo "  GCP_PROJECT_NUMBER=${number}"

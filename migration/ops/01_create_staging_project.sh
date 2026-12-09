#!/usr/bin/env bash
# 01_create_staging_project.sh
#
# Creates the cal2save-staging project, links billing, creates a $200/month budget alert,
# enables the minimum APIs for the SQL Connect experiment, and adds Firebase to the project.
#
# RUN BY: Jacob, in Google Cloud Shell (https://shell.cloud.google.com) while signed in as the account that owns billing.
# NOT RUN BY CLAUDE. Nothing here touches the production project (cal2save) or any real data.
# DOES NOT create Cloud SQL (that is step 02, separate, because that is where the real cost starts).
#
# Usage:
#   bash 01_create_staging_project.sh <BILLING_ACCOUNT_ID> [PROJECT_ID]
#   BILLING_ACCOUNT_ID looks like 0X0X0X-0X0X0X-0X0X0X  (Console > Billing > "Account ID")
#
# Optional env vars:
#   BUDGET_AMOUNT  default "200USD". If your billing account is in ILS, the budget currency MUST match it,
#                  e.g. BUDGET_AMOUNT=750ILS  (the budget API rejects a mismatched currency).
#
# Flags marked [verify] were not checked against the current gcloud reference. The script prints each command
# before running it and stops on the first error (set -e), so a wrong flag fails loudly instead of half-applying.

set -euo pipefail

BILLING="${1:-}"
STAGING="${2:-cal2save-staging}"
PROD="cal2save"
# The billing account (01C7B9-24A8F5-87BEDD) is in ILS, so the budget currency must be ILS (USD gives INVALID_ARGUMENT).
BUDGET_AMOUNT="${BUDGET_AMOUNT:-750ILS}"

if [[ -z "$BILLING" ]]; then
  echo "usage: bash $0 <BILLING_ACCOUNT_ID> [PROJECT_ID]" >&2
  exit 2
fi
if [[ "$STAGING" == "$PROD" ]]; then
  echo "refusing: staging project id must not be the production project id ($PROD)" >&2
  exit 2
fi

run() { echo "+ $*"; "$@"; }

echo "== who am I =="
run gcloud auth list --filter=status:ACTIVE --format="value(account)"

echo
echo "About to do the following:"
echo "  1. create project            : $STAGING"
echo "  2. link billing account      : $BILLING"
echo "  3. create account-wide budget: $BUDGET_AMOUNT / month, alerts at 50% / 90% / 100%"
echo "  4. enable APIs on $STAGING   : serviceusage, cloudresourcemanager, sqladmin, firebase, firebasedataconnect, billingbudgets"
echo "  5. add Firebase to $STAGING"
echo "Nothing is created in $PROD. Cloud SQL is NOT created by this script."
read -r -p "Type YES to continue: " ok
[[ "$ok" == "YES" ]] || { echo "aborted"; exit 1; }

echo
echo "== 1. project =="
if gcloud projects describe "$STAGING" >/dev/null 2>&1; then
  echo "project $STAGING already exists, skipping create"
else
  # Project IDs are global. If "cal2save-staging" is taken, re-run with a different id, e.g. cal2save-stg-2026.
  run gcloud projects create "$STAGING" --name="Cal2Save Staging"
fi

echo
echo "== 2. link billing =="
run gcloud billing projects link "$STAGING" --billing-account="$BILLING"

echo
echo "== 3. budget (account-wide, so it also covers the production project) =="
# The Budget API must be enabled on a project that is used for quota/billing of the call.
run gcloud services enable billingbudgets.googleapis.com --project="$STAGING"
# --billing-project is REQUIRED from Cloud Shell: without it the call is billed to Cloud Shell's own project and fails with SERVICE_DISABLED.
# Do NOT run `gcloud config set billing/quota_project` instead: it made later `gcloud projects describe` calls hang on a hidden enable-API prompt.
EXISTING=$(gcloud billing budgets list --billing-account="$BILLING" --billing-project="$STAGING" --filter="displayName=c2s-monthly" --format="value(name)" 2>/dev/null || true)
if [[ -n "$EXISTING" ]]; then
  echo "budget c2s-monthly already exists ($EXISTING), skipping"
else
  run gcloud billing budgets create --billing-account="$BILLING" --billing-project="$STAGING" --display-name="c2s-monthly" \
    --budget-amount="$BUDGET_AMOUNT" \
    --threshold-rule=percent=0.5 --threshold-rule=percent=0.9 --threshold-rule=percent=1.0
fi
echo "NOTE: a budget only EMAILS you. It does not stop spending. Check the notification emails go to an address you read."

echo
echo "== 4. minimum APIs =="
run gcloud services enable \
  serviceusage.googleapis.com cloudresourcemanager.googleapis.com \
  sqladmin.googleapis.com firebase.googleapis.com firebasedataconnect.googleapis.com \
  --project="$STAGING"                                                                      # [verify] firebasedataconnect name

echo
echo "== 5. add Firebase =="
if command -v firebase >/dev/null 2>&1; then
  run firebase projects:addfirebase "$STAGING"
else
  echo "firebase CLI not found in this shell. Either run: npm i -g firebase-tools && firebase login"
  echo "or open https://console.firebase.google.com > Add project > pick the existing project $STAGING"
fi

echo
echo "== done =="
run gcloud projects describe "$STAGING" --format="value(projectId,lifecycleState)"
run gcloud billing projects describe "$STAGING" --format="value(billingEnabled,billingAccountName)"
echo
echo "Next: tell Claude the result. Do NOT create Cloud SQL yet; step 02 is prepared separately after the roles check."

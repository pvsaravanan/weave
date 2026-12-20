#!/usr/bin/env bash
# Configure the Weave GitHub repository: settings, labels, rulesets, project fields.
# Run from the repo root after the first push, by either partner (needs org owner / repo admin).
# Requires: gh >= 2.60 logged in with scopes repo, admin:org, project  (gh auth refresh -s admin:org,project)
#
# Usage: OWNER=weave-hq REPO=weave scripts/setup-github.sh
set -euo pipefail

OWNER="${OWNER:?set OWNER (org or user that owns the repo)}"
REPO="${REPO:?set REPO (repository name)}"
SETTINGS_DIR="$(cd "$(dirname "$0")/../.github/settings" && pwd)"
R="repos/$OWNER/$REPO"

echo "==> Repository settings"
gh api -X PATCH "$R" --input "$SETTINGS_DIR/repo-settings.json" >/dev/null

echo "==> Labels"
while IFS=$'\t' read -r name color desc; do
  [[ -z "$name" || "$name" == \#* ]] && continue
  gh label create "$name" --repo "$OWNER/$REPO" --color "$color" --description "$desc" --force >/dev/null
  echo "    $name"
done < "$SETTINGS_DIR/labels.tsv"

upsert_ruleset() {
  local file="$1" name id
  name="$(jq -r .name "$file")"
  id="$(gh api "$R/rulesets" --jq ".[] | select(.name == \"$name\") | .id" || true)"
  if [[ -n "$id" ]]; then
    gh api -X PUT "$R/rulesets/$id" --input "$file" >/dev/null && echo "    updated: $name"
  else
    gh api -X POST "$R/rulesets" --input "$file" >/dev/null && echo "    created: $name"
  fi
}
echo "==> Rulesets"
upsert_ruleset "$SETTINGS_DIR/ruleset-main.json"
upsert_ruleset "$SETTINGS_DIR/ruleset-tags.json"

echo "==> Project fields"
PROJECT_NUMBER="${PROJECT_NUMBER:-}"
if [[ -z "$PROJECT_NUMBER" ]]; then
  PROJECT_NUMBER="$(gh project list --owner "$OWNER" --format json --jq '.projects[] | select(.title=="Weave") | .number' | head -1)"
fi
if [[ -z "$PROJECT_NUMBER" ]]; then
  PROJECT_NUMBER="$(gh project create --owner "$OWNER" --title "Weave" --format json --jq .number)"
  echo "    created project #$PROJECT_NUMBER"
fi
existing="$(gh project field-list "$PROJECT_NUMBER" --owner "$OWNER" --format json --jq '.fields[].name')"
add_field() {
  local name="$1"; shift
  if grep -qx "$name" <<<"$existing"; then echo "    exists: $name"; return; fi
  gh project field-create "$PROJECT_NUMBER" --owner "$OWNER" --name "$name" "$@" >/dev/null && echo "    created: $name"
}
add_field "Priority" --data-type SINGLE_SELECT --single-select-options "P0,P1,P2,P3"
add_field "Size" --data-type SINGLE_SELECT --single-select-options "XS,S,M,L,XL"
add_field "Target date" --data-type DATE
gh project link "$PROJECT_NUMBER" --owner "$OWNER" --repo "$REPO" >/dev/null 2>&1 || true

echo "==> Checks"
gh api "$R/rulesets" --jq '.[] | "    ruleset: \(.name) [\(.enforcement)]"'
if ! gh variable list --repo "$OWNER/$REPO" | grep -q WEAVE_BOT_APP_ID; then
  echo "    TODO: set variable WEAVE_BOT_APP_ID and secret WEAVE_BOT_PRIVATE_KEY (release bot)"
fi

cat <<MSG

Done. Remaining manual steps (no API for these):
  - Project: edit the Status field options, add the Cycle iteration field, create views, enable workflows.
  - Discussions: create categories Announcements, Ideas, RFCs, Q&A, Weekly sync.
  - Install the Renovate app and the weave-bot GitHub App on this repository.
See "Step-by-step setup" in the collaboration doc.
MSG

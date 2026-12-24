#!/usr/bin/env bash
# Labels pull request $1 of $REPO from its conventional-commit title (the rules of .github/release-drafter.yml).
set -euo pipefail
pr=$1
title=$(gh pr view "$pr" --repo "$REPO" --json title --jq .title)
body=$(gh pr view "$pr" --repo "$REPO" --json body --jq .body)
labels=()
if grep -qiE '^[a-z]+(\(.+\))?!:' <<<"$title" || grep -q 'BREAKING CHANGE' <<<"$body"; then labels+=(breaking); fi
if grep -qiE '^feat(\(.+\))?!?:' <<<"$title"; then labels+=(enhancement)
elif grep -qiE '^fix(\(.+\))?!?:' <<<"$title"; then labels+=(bug)
elif grep -qiE '^docs(\(.+\))?:' <<<"$title"; then labels+=(documentation)
elif grep -qiE '^(chore|refactor|test|ci|build)(\(.+\))?:' <<<"$title"; then labels+=(chore)
fi
for label in ${labels[@]+"${labels[@]}"}; do
  gh label create "$label" --repo "$REPO" 2>/dev/null || true
  gh pr edit "$pr" --repo "$REPO" --add-label "$label"
done

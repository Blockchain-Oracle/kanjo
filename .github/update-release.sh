#!/usr/bin/env bash
# Puts the given app files in the GitHub release for this version, replacing older ones of the same name.
# Run by .github/workflows/mobile-release.yml.
set -euo pipefail

tag="v$(jq -r .expo.version apps/mobile/app.json)"
{
  cat .github/release-notes.md
  echo
  echo "Last updated from ${GITHUB_SHA::7} on $(date -u '+%-d %B %Y, %H:%M UTC')."
} > notes.md

if ! gh release view "$tag" > /dev/null 2>&1; then
  gh release create "$tag" --target "$GITHUB_SHA" --title "Kanjo ${tag#v}" --notes-file notes.md
fi
gh release upload "$tag" "$@" --clobber
gh api --silent -X PATCH "repos/$GITHUB_REPOSITORY/git/refs/tags/$tag" -f sha="$GITHUB_SHA" -F force=true
gh release edit "$tag" --notes-file notes.md

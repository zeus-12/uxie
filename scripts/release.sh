#!/usr/bin/env bash
# Cut a release with a single version input:
#   pnpm release 0.1.1
# Bumps apps/desktop/package.json, commits, tags v0.1.1, and pushes branch + tag.
# Pushing the tag is what triggers the GitHub Actions release build; the script then
# waits for that build and points the Homebrew cask at the new DMG.
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: pnpm release <version>   e.g. pnpm release 0.1.1" >&2
  exit 1
fi

v="${1#v}"   # accept either 0.1.1 or v0.1.1
tag="v$v"

if [[ ! "$v" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "version must look like 0.1.1 (the app's update check can't compare anything else)" >&2
  exit 1
fi

branch="$(git rev-parse --abbrev-ref HEAD)"
if [ "$branch" != "main" ]; then
  echo "releases must be cut from main (you are on '$branch')" >&2
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "working tree not clean — commit or stash first" >&2
  exit 1
fi

(cd apps/desktop && npm version "$v" --no-git-tag-version)
git commit -am "release $tag"
git tag "$tag"
git push
git push origin "$tag"

echo "pushed $tag — building in the Actions tab"
bash "$(dirname "$0")/bump-cask.sh" "$v"

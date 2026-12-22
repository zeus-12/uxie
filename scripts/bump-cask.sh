#!/usr/bin/env bash
# Runs locally with your `gh` login because CI has no token for the tap.
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "usage: bash scripts/bump-cask.sh <version>   e.g. 0.2.0" >&2
  exit 1
fi

v="${1#v}"
tag="v$v"
repo="zeus-12/uxie"
tap="zeus-12/homebrew-uxie"
cask="Casks/uxie.rb"
asset="Uxie-$v-arm64.dmg"
poll_seconds=20
timeout_seconds=$((40 * 60))

commit="$(gh api "repos/$repo/commits/$tag" --jq .sha)"
errors="$(mktemp)"
work=""
trap 'rm -rf "$errors" "$work"' EXIT
waited=0
finished=""
echo "waiting for $asset on ${tag}…"
while :; do
  # On a 404 gh prints the error body to stdout, so only a successful call's output is a digest.
  if digest="$(gh api "repos/$repo/releases/tags/$tag" \
    --jq ".assets[] | select(.name == \"$asset\") | .digest" 2>"$errors")"; then
    [ -z "$digest" ] || break
    looked_up=1
  elif grep -q "HTTP 404" "$errors"; then
    looked_up=1
  else
    looked_up=""
    cat "$errors" >&2
  fi

  if [ -n "$finished" ] && [ -n "$looked_up" ]; then
    echo "release build for $tag succeeded but $asset isn't on the release — cask not touched" >&2
    exit 1
  fi

  conclusion="$(gh run list --repo "$repo" --workflow release.yml --branch "$tag" --commit "$commit" \
    --json conclusion --jq '.[0].conclusion // ""')" || conclusion=""
  if [ "$conclusion" = "success" ]; then
    finished=1
  elif [ -n "$conclusion" ]; then
    echo "release build for $tag finished with '$conclusion' — cask not touched" >&2
    exit 1
  fi

  if [ "$waited" -ge "$timeout_seconds" ]; then
    echo "gave up after $((timeout_seconds / 60))m — rerun: bash scripts/bump-cask.sh $v" >&2
    exit 1
  fi
  sleep "$poll_seconds"
  waited=$((waited + poll_seconds))
done

case "$digest" in
  sha256:*) sha="${digest#sha256:}" ;;
  *)
    echo "unexpected digest '$digest' on $asset" >&2
    exit 1
    ;;
esac

work="$(mktemp -d)"
gh repo clone "$tap" "$work" -- --depth 1 --quiet

sed -i '' -E "s|^  version \".*\"$|  version \"$v\"|" "$work/$cask"
sed -i '' -E "s|^  sha256 \".*\"$|  sha256 \"$sha\"|" "$work/$cask"
if ! grep -q "^  version \"$v\"$" "$work/$cask" || ! grep -q "^  sha256 \"$sha\"$" "$work/$cask"; then
  echo "couldn't find the version and sha256 lines in $cask — cask not touched" >&2
  exit 1
fi

if git -C "$work" diff --quiet; then
  echo "cask already at $v"
  exit 0
fi

git -C "$work" commit -qam "uxie $v"
git -C "$work" push -q
echo "cask now at $v — brew upgrade --cask zeus-12/uxie/uxie"

#!/usr/bin/env bash
# Produce a build locally. This script does not publish it.
set -euo pipefail
umask 077
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
build=${1:?usage: deploy/package.sh BUILD /absolute/output-directory}
out=${2:?supply an absolute output directory}
[[ $build =~ ^[0-9]+$ && $out = /* ]] || exit 2
mkdir -p -- "$out"
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
sha=$(git -C "$root" rev-parse --short=7 HEAD)
mkdir "$work/src"
git -C "$root" archive HEAD | tar xf - -C "$work/src"
rm -rf -- "$work/src/public/img"
# Use tracked assets from HEAD only. Never copy local data or any file named .env.
find "$work/src" -type f \( -name '.env' -o -name '.env.*' -o -iname '*.sqlite' -o -iname '*.sqlite-*' -o -iname '*.sqlite3' -o -iname '*.sqlite3-*' -o -iname '*.db' \) -delete
printf '{"build":"%s","sha":"%s","at":"%s"}\n' "$build" "$sha" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$work/src/data/build.json"
tar czf "$work/package.tgz" -C "$work/src" .
tar tzf "$work/package.tgz" > "$work/manifest"
# Names and contents: a database file, an env file or anything carrying a
# credential fails the build here, before the tarball leaves this machine.
if ! node "$root/tools/packguard.mjs" "$work/package.tgz"; then
  printf '%s\n' 'Package carries data or credentials; nothing exported.' >&2; exit 1
fi
if grep -Eq '(^|/)(\.env([./]|$)|[^/]*\.(sqlite3?|db)([./-]|$)|public/img/|\.git/|node_modules/)' "$work/manifest"; then
  printf '%s\n' 'Unsafe entry in package; nothing exported.' >&2; exit 1
fi
install -m 600 "$work/package.tgz" "$out/1-ia-code-$build.tgz"
sed "s/__BUILD__/$build/g" "$work/src/deploy/host-Dockerfile" > "$out/Dockerfile"
printf 'Local only: %s (build %s, %s)\n' "$out/1-ia-code-$build.tgz" "$build" "$sha"

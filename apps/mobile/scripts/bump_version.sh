#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PUBSPEC="$APP_DIR/pubspec.yaml"

usage() {
  cat <<'EOF'
Bump versi aplikasi scanner pada pubspec.yaml.

Pemakaian:
  ./scripts/bump_version.sh [patch|minor|major] [opsi]
  ./scripts/bump_version.sh <versi> [opsi]
  ./scripts/bump_version.sh --build-only

Contoh:
  ./scripts/bump_version.sh                 # 1.0.0+1 -> 1.0.1+2
  ./scripts/bump_version.sh minor           # 1.0.1+2 -> 1.1.0+3
  ./scripts/bump_version.sh 2.0.0           # 1.1.0+3 -> 2.0.0+4
  ./scripts/bump_version.sh 2.0.0+10        # build number eksplisit
  ./scripts/bump_version.sh --build 42      # ganti build number saja
  ./scripts/bump_version.sh --build-only    # build number +1, versi tetap
  ./scripts/bump_version.sh patch --dry-run

Opsi:
  --build <n>   Set build number secara eksplisit.
  --build-only  Hanya naikkan build number, versi tetap.
  --dry-run     Tampilkan hasil tanpa mengubah pubspec.yaml.
  -h, --help    Tampilkan bantuan ini.
EOF
}

fail() {
  echo "Error: $*" >&2
  exit 1
}

mode="patch"
explicit=""
build_override=""
build_only=0
dry_run=0
positional=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help)
      usage
      exit 0
      ;;
    --build)
      [[ $# -ge 2 ]] || fail "Opsi --build membutuhkan nilai."
      build_override="$2"
      shift 2
      ;;
    --build=*)
      build_override="${1#*=}"
      shift
      ;;
    --build-only)
      build_only=1
      shift
      ;;
    --dry-run)
      dry_run=1
      shift
      ;;
    --)
      shift
      ;;
    -*)
      echo "Opsi tidak dikenal: $1" >&2
      usage >&2
      exit 1
      ;;
    *)
      [[ -z "$positional" ]] || fail "Hanya satu argumen versi/mode yang diperbolehkan."
      positional="$1"
      shift
      ;;
  esac
done

if [[ -n "$positional" ]]; then
  case "$positional" in
    patch | minor | major)
      mode="$positional"
      ;;
    *)
      if [[ "$positional" =~ ^[0-9]+\.[0-9]+\.[0-9]+(\+[0-9]+)?$ ]]; then
        explicit="$positional"
      else
        fail "Versi/mode tidak valid: $positional. Gunakan patch|minor|major atau format x.y.z / x.y.z+build."
      fi
      ;;
  esac
fi

if [[ $build_only -eq 1 && -n "$explicit" ]]; then
  fail "--build-only tidak dapat digabung dengan versi eksplisit."
fi

# --build tanpa mode/versi hanya mengganti build number, versi tetap.
if [[ -n "$build_override" && -z "$positional" ]]; then
  build_only=1
fi

[[ -f "$PUBSPEC" ]] || fail "pubspec.yaml tidak ditemukan: $PUBSPEC"

current="$(
  awk -F: '/^version:/ {
    sub(/^[ \t]+/, "", $2);
    sub(/[ \t]+$/, "", $2);
    print $2;
    exit
  }' "$PUBSPEC"
)"
[[ -n "$current" ]] || fail "Baris 'version:' tidak ditemukan di pubspec.yaml."

base="${current%%+*}"
current_build="${current#*+}"
if [[ "$current_build" == "$current" ]]; then
  current_build=0
fi

[[ "$base" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]] ||
  fail "Format versi saat ini tidak valid: $current"

explicit_build=""
if [[ $build_only -eq 1 ]]; then
  new_base="$base"
elif [[ -n "$explicit" ]]; then
  new_base="${explicit%%+*}"
  if [[ "$explicit" == *+* ]]; then
    explicit_build="${explicit##*+}"
  fi
else
  major="${BASH_REMATCH[1]}"
  minor="${BASH_REMATCH[2]}"
  patch="${BASH_REMATCH[3]}"

  case "$mode" in
    patch)
      patch=$((patch + 1))
      ;;
    minor)
      minor=$((minor + 1))
      patch=0
      ;;
    major)
      major=$((major + 1))
      minor=0
      patch=0
      ;;
  esac

  new_base="$major.$minor.$patch"
fi

[[ "$new_base" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] ||
  fail "Format versi baru tidak valid: $new_base"

if [[ -n "$explicit_build" ]]; then
  new_build="$explicit_build"
elif [[ -n "$build_override" ]]; then
  new_build="$build_override"
else
  new_build=$((current_build + 1))
fi

[[ "$new_build" =~ ^[0-9]+$ ]] || fail "Build number tidak valid: $new_build"
((new_build > 0)) || fail "Build number harus lebih besar dari 0."

new_version="${new_base}+${new_build}"

if [[ "$new_version" == "$current" ]]; then
  echo "Versi tidak berubah: $current"
  exit 0
fi

if [[ $dry_run -eq 1 ]]; then
  printf 'Versi saat ini : %s\nVersi baru     : %s (dry-run, pubspec tidak diubah)\n' \
    "$current" "$new_version"
  exit 0
fi

tmp="$(mktemp "${PUBSPEC}.XXXXXX")"
awk -v version="$new_version" '
  BEGIN { replaced = 0 }
  /^version:/ && replaced == 0 {
    print "version: " version
    replaced = 1
    next
  }
  { print }
' "$PUBSPEC" >"$tmp"

cat "$tmp" >"$PUBSPEC"
rm -f "$tmp"

printf 'Versi diperbarui: %s -> %s\n' "$current" "$new_version"
printf 'File            : %s\n' "$PUBSPEC"

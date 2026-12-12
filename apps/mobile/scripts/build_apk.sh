#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PUBSPEC="$APP_DIR/pubspec.yaml"
KEY_PROPERTIES="$APP_DIR/android/key.properties"

DEFAULT_API_BASE_URL="https://event.tes123.id/api/v1"
API_BASE_URL="${API_BASE_URL:-}"
BUMP_MODE=""
BUILD_NAME=""
BUILD_NUMBER=""
OUTPUT_DIR="${OUTPUT_DIR:-$APP_DIR/dist}"
TARGET="lib/main.dart"
SPLIT_PER_ABI=0
OBFUSCATE=0
RUN_ANALYZE=0
REQUIRE_SIGNING=0
DART_DEFINES=()

usage() {
  cat <<'EOF'
Build APK release aplikasi scanner Flutter.

Pemakaian:
  ./scripts/build_apk.sh [opsi]

Opsi:
  --api-base-url <url>   Base URL API yang ditanam ke APK.
                         Default: $API_BASE_URL atau https://event.tes123.id/api/v1
  --bump [mode]          Naikkan versi sebelum build (patch|minor|major).
                         Tanpa nilai = patch.
  --build-name <versi>   Override nama versi Flutter (mis. 1.2.0).
  --build-number <n>     Override build number Flutter (versionCode).
  --output-dir <dir>     Direktori hasil APK. Default: apps/mobile/dist
  --target <file>        Entry point Dart. Default: lib/main.dart
  --split-per-abi        Buat APK terpisah per ABI (lebih kecil per perangkat).
  --obfuscate            Obfuscate kode Dart + simpan symbol di build/symbols.
  --analyze              Jalankan flutter analyze dan flutter test dulu.
  --require-signing      Gagalkan build jika android/key.properties tidak ada.
  --dart-define <kv>     Tambahan dart-define (boleh diulang).
  -h, --help             Tampilkan bantuan ini.

Contoh:
  ./scripts/build_apk.sh --bump patch
  ./scripts/build_apk.sh --api-base-url http://10.0.2.2:3000/api/v1
  API_BASE_URL=https://event.tes123.id/api/v1 ./scripts/build_apk.sh --split-per-abi
  ./scripts/build_apk.sh --bump minor --analyze --require-signing
EOF
}

fail() {
  echo "Error: $*" >&2
  exit 1
}

info() {
  echo "==> $*"
}

read_version() {
  awk -F: '/^version:/ {
    sub(/^[ \t]+/, "", $2);
    sub(/[ \t]+$/, "", $2);
    print $2;
    exit
  }' "$PUBSPEC"
}

sha256_file() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{ print $1 }'
  elif command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{ print $1 }'
  else
    echo "(tool sha256 tidak tersedia)"
  fi
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h | --help)
      usage
      exit 0
      ;;
    --api-base-url)
      [[ $# -ge 2 ]] || fail "Opsi --api-base-url membutuhkan nilai."
      API_BASE_URL="$2"
      shift 2
      ;;
    --api-base-url=*)
      API_BASE_URL="${1#*=}"
      shift
      ;;
    --bump)
      if [[ $# -ge 2 && "$2" =~ ^(patch|minor|major)$ ]]; then
        BUMP_MODE="$2"
        shift 2
      else
        BUMP_MODE="patch"
        shift
      fi
      ;;
    --bump=*)
      BUMP_MODE="${1#*=}"
      shift
      ;;
    --build-name)
      [[ $# -ge 2 ]] || fail "Opsi --build-name membutuhkan nilai."
      BUILD_NAME="$2"
      shift 2
      ;;
    --build-name=*)
      BUILD_NAME="${1#*=}"
      shift
      ;;
    --build-number)
      [[ $# -ge 2 ]] || fail "Opsi --build-number membutuhkan nilai."
      BUILD_NUMBER="$2"
      shift 2
      ;;
    --build-number=*)
      BUILD_NUMBER="${1#*=}"
      shift
      ;;
    --output-dir)
      [[ $# -ge 2 ]] || fail "Opsi --output-dir membutuhkan nilai."
      OUTPUT_DIR="$2"
      shift 2
      ;;
    --output-dir=*)
      OUTPUT_DIR="${1#*=}"
      shift
      ;;
    --target)
      [[ $# -ge 2 ]] || fail "Opsi --target membutuhkan nilai."
      TARGET="$2"
      shift 2
      ;;
    --target=*)
      TARGET="${1#*=}"
      shift
      ;;
    --split-per-abi)
      SPLIT_PER_ABI=1
      shift
      ;;
    --obfuscate)
      OBFUSCATE=1
      shift
      ;;
    --analyze)
      RUN_ANALYZE=1
      shift
      ;;
    --require-signing)
      REQUIRE_SIGNING=1
      shift
      ;;
    --dart-define)
      [[ $# -ge 2 ]] || fail "Opsi --dart-define membutuhkan nilai KEY=VALUE."
      DART_DEFINES+=("$2")
      shift 2
      ;;
    --dart-define=*)
      DART_DEFINES+=("${1#*=}")
      shift
      ;;
    --)
      shift
      ;;
    *)
      echo "Opsi tidak dikenal: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

command -v flutter >/dev/null 2>&1 ||
  fail "flutter tidak ditemukan di PATH. Pastikan Flutter SDK sudah terpasang."

[[ -f "$PUBSPEC" ]] || fail "pubspec.yaml tidak ditemukan: $PUBSPEC"
[[ -f "$APP_DIR/$TARGET" ]] || fail "Target Dart tidak ditemukan: $APP_DIR/$TARGET"

if [[ -n "$BUMP_MODE" ]]; then
  case "$BUMP_MODE" in
    patch | minor | major) ;;
    *) fail "Mode bump tidak valid: $BUMP_MODE (gunakan patch|minor|major)." ;;
  esac

  info "Bump versi ($BUMP_MODE)"
  bash "$SCRIPT_DIR/bump_version.sh" "$BUMP_MODE"
fi

VERSION="$(read_version)"
[[ -n "$VERSION" ]] || fail "Tidak dapat membaca versi dari pubspec.yaml."

EFFECTIVE_VERSION="$VERSION"
if [[ -n "$BUILD_NAME" || -n "$BUILD_NUMBER" ]]; then
  base_version="${VERSION%%+*}"
  build_version="${VERSION#*+}"
  if [[ "$build_version" == "$VERSION" ]]; then
    build_version=""
  fi
  if [[ -n "$BUILD_NAME" ]]; then
    base_version="$BUILD_NAME"
  fi
  if [[ -n "$BUILD_NUMBER" ]]; then
    build_version="$BUILD_NUMBER"
  fi

  if [[ -n "$build_version" ]]; then
    EFFECTIVE_VERSION="${base_version}+${build_version}"
  else
    EFFECTIVE_VERSION="$base_version"
  fi
fi

if [[ -z "$API_BASE_URL" ]]; then
  API_BASE_URL="$DEFAULT_API_BASE_URL"
  info "API_BASE_URL tidak diatur, memakai default: $API_BASE_URL"
fi

API_BASE_URL="${API_BASE_URL%/}"
[[ "$API_BASE_URL" =~ ^https?:// ]] ||
  fail "URL API tidak valid: $API_BASE_URL (harus diawali http:// atau https://)."

if [[ "$API_BASE_URL" == http://* ]]; then
  echo "Peringatan: URL API memakai HTTP. Build release Android memblokir cleartext traffic;" >&2
  echo "           gunakan HTTPS atau sesuaikan konfigurasi Android jika ini build internal." >&2
fi

SIGNING_LABEL="debug key"
if [[ -f "$KEY_PROPERTIES" ]]; then
  SIGNING_LABEL="release key"
else
  echo "Peringatan: $KEY_PROPERTIES tidak ditemukan." >&2
  echo "           APK akan ditandatangani dengan debug key dan tidak siap untuk Play Store." >&2
  echo "           Lihat apps/mobile/README.md untuk cara membuat keystore release." >&2

  if [[ $REQUIRE_SIGNING -eq 1 ]]; then
    fail "Signing release diwajibkan tetapi key.properties tidak ditemukan."
  fi
fi

VERSION_SLUG="${EFFECTIVE_VERSION//+/_}"
mkdir -p "$OUTPUT_DIR"
OUTPUT_DIR="$(cd "$OUTPUT_DIR" && pwd)"

pushd "$APP_DIR" >/dev/null
trap 'popd >/dev/null' EXIT

info "Mengambil dependency Flutter"
flutter pub get

if [[ $RUN_ANALYZE -eq 1 ]]; then
  info "Menjalankan flutter analyze"
  flutter analyze

  info "Menjalankan flutter test"
  flutter test
fi

BUILD_ARGS=(
  build apk
  --release
  --target "$TARGET"
  "--dart-define=API_BASE_URL=$API_BASE_URL"
)

if [[ -n "$BUILD_NAME" ]]; then
  BUILD_ARGS+=(--build-name "$BUILD_NAME")
fi
if [[ -n "$BUILD_NUMBER" ]]; then
  BUILD_ARGS+=(--build-number "$BUILD_NUMBER")
fi
if [[ $SPLIT_PER_ABI -eq 1 ]]; then
  BUILD_ARGS+=(--split-per-abi)
fi
if [[ $OBFUSCATE -eq 1 ]]; then
  BUILD_ARGS+=(
    --obfuscate
    "--split-debug-info=$APP_DIR/build/symbols/$VERSION_SLUG"
  )
fi
if [[ ${#DART_DEFINES[@]} -gt 0 ]]; then
  for define in "${DART_DEFINES[@]}"; do
    BUILD_ARGS+=("--dart-define=$define")
  done
fi

info "Build APK release versi $EFFECTIVE_VERSION"
info "API base URL: $API_BASE_URL"
info "Signing     : $SIGNING_LABEL"

flutter "${BUILD_ARGS[@]}"

APK_SOURCE_DIR="$APP_DIR/build/app/outputs/flutter-apk"
if [[ $SPLIT_PER_ABI -eq 1 ]]; then
  shopt -s nullglob
  APK_FILES=("$APK_SOURCE_DIR"/app-*-release.apk)
  shopt -u nullglob
else
  APK_FILES=("$APK_SOURCE_DIR/app-release.apk")
fi

[[ ${#APK_FILES[@]} -gt 0 ]] || fail "APK hasil build tidak ditemukan di $APK_SOURCE_DIR"

info "Menyalin APK ke $OUTPUT_DIR"
for source in "${APK_FILES[@]}"; do
  [[ -f "$source" ]] || fail "File APK tidak ditemukan: $source"

  filename="$(basename "$source")"
  if [[ "$filename" == "app-release.apk" ]]; then
    destination="$OUTPUT_DIR/event-platform-scanner-$VERSION_SLUG.apk"
  else
    abi="${filename#app-}"
    abi="${abi%-release.apk}"
    destination="$OUTPUT_DIR/event-platform-scanner-$VERSION_SLUG-$abi.apk"
  fi

  cp -f "$source" "$destination"
  size="$(du -h "$destination" | awk '{ print $1 }')"
  checksum="$(sha256_file "$destination")"

  printf '  %s (%s)\n    SHA-256: %s\n' "$destination" "$size" "$checksum"
done

if [[ "$SIGNING_LABEL" == "debug key" ]]; then
  echo
  echo "PERINGATAN: APK ini memakai debug key. Jangan unggah ke Play Store;" >&2
  echo "           siapkan apps/mobile/android/key.properties untuk signing release." >&2
fi

echo
echo "Build selesai: versi $EFFECTIVE_VERSION, signing $SIGNING_LABEL."

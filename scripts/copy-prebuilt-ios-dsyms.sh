#!/bin/bash

set -euo pipefail

# Xcode creates the archive dSYM directory during install/archive builds.
if [[ "${CONFIGURATION:-}" != "Release" || "${ACTION:-}" != "install" ]]; then
  exit 0
fi

if [[ -z "${DWARF_DSYM_FOLDER_PATH:-}" ]]; then
  exit 0
fi

PROJECT_ROOT="$(cd "$SRCROOT/.." && pwd)"
CACHE_DIR="${PROJECT_ROOT}/.dsym-cache"
RN_VERSION="$(plutil -extract version raw -o - "${PROJECT_ROOT}/node_modules/react-native/package.json")"
HERMES_VERSION="$(awk -F= '$1 == "HERMES_V1_VERSION_NAME" { print $2 }' \
  "${PROJECT_ROOT}/node_modules/react-native/sdks/hermes-engine/version.properties")"

mkdir -p "${CACHE_DIR}" "${DWARF_DSYM_FOLDER_PATH}"

core_archive="${CACHE_DIR}/react-native-core-${RN_VERSION}-dSYM-release.tar.gz"
dependencies_archive="${CACHE_DIR}/react-native-dependencies-${RN_VERSION}-dSYM-release.tar.gz"
hermes_archive="${CACHE_DIR}/hermes-${HERMES_VERSION}-dSYM-release.tar.gz"

download() {
  local url="$1"
  local destination="$2"
  if [[ -f "${destination}" ]]; then
    return
  fi
  curl --fail --location --silent --show-error --retry 3 \
    --output "${destination}.tmp" "${url}"
  mv "${destination}.tmp" "${destination}"
}

download \
  "https://repo1.maven.org/maven2/com/facebook/react/react-native-artifacts/${RN_VERSION}/react-native-artifacts-${RN_VERSION}-reactnative-core-dSYM-release.tar.gz" \
  "${core_archive}"
download \
  "https://repo1.maven.org/maven2/com/facebook/react/react-native-artifacts/${RN_VERSION}/react-native-artifacts-${RN_VERSION}-reactnative-dependencies-dSYM-release.tar.gz" \
  "${dependencies_archive}"
download \
  "https://repo1.maven.org/maven2/com/facebook/hermes/hermes-ios/${HERMES_VERSION}/hermes-ios-${HERMES_VERSION}-hermes-framework-dSYM-release.tar.gz" \
  "${hermes_archive}"

work_dir="$(mktemp -d)"
trap 'rm -rf "${work_dir}"' EXIT

mkdir -p "${work_dir}/core" "${work_dir}/dependencies" "${work_dir}/hermes"
tar -xzf "${core_archive}" -C "${work_dir}/core" ./ios-arm64/React.framework.dSYM
tar -xzf "${dependencies_archive}" -C "${work_dir}/dependencies" ./ios-arm64/ReactNativeDependencies.framework.dSYM
tar -xzf "${hermes_archive}" -C "${work_dir}/hermes" ./iphoneos/hermesvm.framework.dSYM

for dsym in \
  "${work_dir}/core/ios-arm64/React.framework.dSYM" \
  "${work_dir}/dependencies/ios-arm64/ReactNativeDependencies.framework.dSYM" \
  "${work_dir}/hermes/iphoneos/hermesvm.framework.dSYM"; do
  destination="${DWARF_DSYM_FOLDER_PATH}/$(basename "${dsym}")"
  rm -rf "${destination}"
  cp -R "${dsym}" "${destination}"
done

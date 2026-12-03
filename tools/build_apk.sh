#!/usr/bin/env bash
# Builds the Android APK (WebView shell + bundled HTML5 game) using only the
# command-line Android build tools (aapt, dx, zipalign, apksigner) — no Gradle.
# Requirements (Debian/Ubuntu): apt-get install android-sdk android-sdk-platform-23 openjdk-17-jdk
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK:-/usr/lib/android-sdk}"
BT="$SDK/build-tools/$(ls "$SDK/build-tools" | grep -v debian | sort -V | tail -1)"
PLATFORM_JAR="${ANDROID_JAR:-$(ls -d "$SDK"/platforms/android-*/android.jar | sort -V | tail -1)}"
SHELL_DIR="$ROOT/android/webview-shell"
OUT="$ROOT/android/build"
APK_NAME="${APK_NAME:-LegendsOfEternity.apk}"
rm -rf "$OUT"; mkdir -p "$OUT"/{gen,classes,dex,assets/www,res}
echo "== build web"
(cd "$ROOT/web" && npm run build --silent)
cp -rL "$ROOT/web/dist/." "$OUT/assets/www/"
find "$OUT/assets/www" -name "*.ogg" -delete   # web build uses the MP3 copies
echo "== launcher icons"
python3 "$ROOT/tools/gen_launcher_icon.py" "$OUT/res"
cp -r "$SHELL_DIR/res/." "$OUT/res/"
echo "== aapt package resources"
aapt package -f -m -J "$OUT/gen" -M "$SHELL_DIR/AndroidManifest.xml" -S "$OUT/res" -I "$PLATFORM_JAR" -F "$OUT/unaligned.apk" -A "$OUT/assets" -0 ogg -0 png
echo "== javac"
javac --release 8 -nowarn -Xlint:-options -cp "$PLATFORM_JAR" -d "$OUT/classes" $(find "$SHELL_DIR/src" "$OUT/gen" -name '*.java')
echo "== dx"
"$BT/dx" --dex --output="$OUT/dex/classes.dex" "$OUT/classes"
(cd "$OUT/dex" && aapt add "$OUT/unaligned.apk" classes.dex >/dev/null)
echo "== zipalign"
zipalign -f -p 4 "$OUT/unaligned.apk" "$OUT/aligned.apk"
KS="${KEYSTORE:-$ROOT/android/debug.keystore}"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias loe -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Legends of Eternity Debug,O=LoE,C=US" >/dev/null 2>&1
fi
echo "== apksigner"
apksigner sign --ks "$KS" --ks-pass pass:${KS_PASS:-android} --ks-key-alias ${KS_ALIAS:-loe} --min-sdk-version 21 --out "$OUT/$APK_NAME" "$OUT/aligned.apk"
apksigner verify --verbose "$OUT/$APK_NAME" | head -5
mkdir -p "$ROOT/builds"
cp "$OUT/$APK_NAME" "$ROOT/builds/$APK_NAME"
ls -la "$ROOT/builds/$APK_NAME"

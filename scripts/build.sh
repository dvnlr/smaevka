#!/bin/bash
set -e
export ANDROID_HOME=${ANDROID_HOME:-$HOME/Library/Android/sdk}
export NODE_ENV=production
umask 077
keys="$HOME/.kachalka-signing"
mkdir -p "$keys" private
if [ ! -e "$keys/release.jks" ]; then
  openssl rand -hex 32 > "$keys/password"
  keytool -genkeypair -keystore "$keys/release.jks" -storepass:file "$keys/password" -alias kachalka -keyalg RSA -keysize 3072 -validity 12000 -dname CN=Kachalka
fi
npx expo prebuild -p android --no-install
sed -i.bak '/release {/,$s/signingConfig signingConfigs.debug/signingConfig null/g' android/app/build.gradle
# Leave padding for round and squircle launcher masks.
res=android/app/src/main/res
for file in ic_launcher ic_launcher_round; do
  cp scripts/launcher.xml "$res/mipmap-anydpi-v26/$file.xml"
done
(cd android && ./gradlew :app:assembleRelease --max-workers=3 "-Dorg.gradle.jvmargs=-Xmx3072m -XX:MaxMetaspaceSize=1024m" -PreactNativeArchitectures=arm64-v8a "${@}")
signer="$ANDROID_HOME/build-tools/36.1.0/apksigner"
"$signer" sign --ks "$keys/release.jks" --ks-pass file:"$keys/password" --out private/Smaevka.apk android/app/build/outputs/apk/release/app-release-unsigned.apk
"$signer" verify --verbose private/Smaevka.apk

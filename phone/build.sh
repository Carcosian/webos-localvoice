set -e
V=$(sed -n 's/.*versionName="\([^"]*\)".*/\1/p' AndroidManifest.xml)
J=/usr/lib/android-sdk/platforms/android-23/android.jar
CP=aar/classes.jar:kotlin-stdlib.jar:/usr/share/java/commons-compress.jar
rm -rf obj dex pkg; mkdir -p obj dex pkg/lib/arm64-v8a
javac -nowarn -source 8 -target 8 -bootclasspath $J -cp $CP -d obj src/lv/*.java 2>&1 | grep -v warning || true
mkdir -p std && (cd std && unzip -oq ../kotlin-stdlib.jar -x 'META-INF/*')
dalvik-exchange --dex --min-sdk-version=26 --output=dex obj aar/classes.jar std /usr/share/java/commons-compress.jar
aapt package -f -M AndroidManifest.xml -S res -A assets -I $J -F base.apk
cp dex/*.dex pkg/; cp aar/jni/arm64-v8a/libonnxruntime.so aar/jni/arm64-v8a/libsherpa-onnx-jni.so pkg/lib/arm64-v8a/
(cd pkg && zip -qr ../base.apk .)
zipalign -f 4 base.apk aligned.apk
: "${LV_KEY:?set LV_KEY to your keystore path}" "${LV_PASS:?set LV_PASS to its password}"
apksigner sign --ks "$LV_KEY" --ks-pass env:LV_PASS --out "local-voice-$V.apk" aligned.apk

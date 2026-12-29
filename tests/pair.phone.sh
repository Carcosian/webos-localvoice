# The phone's pairing and signing maths (Wire.java) against the TV's receiver. Needs node and a JDK.
# Uses port 8099 of this machine.
cd "$(dirname "$0")/.." || exit 1
D=$(mktemp -d)
javac -d "$D" phone/src/lv/Wire.java tests/PhonePair.java || exit 1
export LV_DIR="$D" LV_RUN="$D"
node -e "require('./app/service/receiver.js')({DEVICES:[{},{}],address:()=>null,warn:console.log,toast:()=>{}})" &
TV=$!
sleep 1
CODE=$(node app/service/auth.js start | sed 's/.*"code":"\([0-9]*\)".*/\1/')
java -cp "$D" lv.PhonePair "$CODE"; R=$?
kill $TV
exit $R

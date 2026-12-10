set -u
B=http://localhost:3450
R=$(curl -s -m 10 -X POST "$B/api/assignments/genhi001/room" -H 'content-type: application/json' -d '{"name":"RetHi1"}' | jq -r .room)
act() { curl -s -m 10 -X POST "$B/api/room/$R/act" -H 'content-type: application/json' -d "{\"name\":\"RetHi1\"$1}" > /dev/null; }
state() { curl -s -m 10 "$B/api/room/$R/state?name=RetHi1"; }
S=$(state)
for i in $(seq 1 12); do
  CUR=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].type'); [ "$CUR" = "question" ] && break
  act ",\"type\":\"next\""; sleep 0.3; S=$(state)
done
QID=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].bid')
act ",\"type\":\"answer\",\"qid\":\"$QID\",\"option\":0,\"ms\":2000"
act ",\"type\":\"answer\",\"qid\":\"$QID\",\"option\":1,\"ms\":3000"
S=$(state)
echo "block: $(echo "$S" | jq -r '.idx as $x | .blocks[$x].type') title: $(echo "$S" | jq -r '.idx as $x | .blocks[$x].title // ""')"
echo "body: $(echo "$S" | jq -r '.idx as $x | .blocks[$x].body // ""' | tr '\n' '|' | head -c 500)"

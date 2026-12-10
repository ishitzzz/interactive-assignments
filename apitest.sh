set -u
B=http://localhost:3450
R=$(curl -s -m 10 -X POST "$B/api/assignments/abdba3ab/room" -H 'content-type: application/json' -d '{"name":"RetApi1"}' | jq -r .room)
echo "room=$R"
act() { curl -s -m 10 -X POST "$B/api/room/$R/act" -H 'content-type: application/json' -d "{\"name\":\"RetApi1\"$1}"; echo; }
state() { curl -s -m 10 "$B/api/room/$R/state?name=RetApi1" ; }
S=$(state)
for i in 1 2 3 4 5 6 7 8; do
  CUR=$(echo "$S" | jq -r --argjson i 0 '.idx as $x | .blocks[$x].type')
  echo "step $i current=$CUR"
  [ "$CUR" = "question" ] && break
  act ",\"type\":\"next\"" > /dev/null
  sleep 1.6
  S=$(state)
done
QID=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].bid')
echo "qid=$QID"
echo "answer1: $(act ",\"type\":\"answer\",\"qid\":\"$QID\",\"option\":0,\"ms\":3000")"
echo "answer2: $(act ",\"type\":\"answer\",\"qid\":\"$QID\",\"option\":1,\"ms\":4000")"
S=$(state)
echo "after two wrong: current block type=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].type') title=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].title // ""')"
echo "body: $(echo "$S" | jq -r '.idx as $x | .blocks[$x].body // ""' | tr '\n' '|' | head -c 400)"
act ",\"type\":\"next\"" > /dev/null; sleep 1.6
S=$(state)
NQ=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].bid')
echo "next block: type=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].type') bid=$NQ stem=$(echo "$S" | jq -r '.idx as $x | .blocks[$x].stem // ""' | head -c 90)"
echo "answer fresh: $(act ",\"type\":\"answer\",\"qid\":\"$NQ\",\"option\":0,\"ms\":2000")"
echo "ROOM=$R"

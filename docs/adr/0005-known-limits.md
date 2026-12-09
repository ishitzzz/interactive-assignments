# 5. Known limits we accepted for now

- Student identity in a room is a name plus an HMAC token issued on first join (audit F11). Today a missing or wrong token is only counted; `IA_TOKEN_ENFORCE=1` refuses it. Enforcing locks out a student who clears storage or changes device.
- The competition score for graph and game blocks is still sent by the browser (audit F12). Interim: scores under 2 seconds after the same student's previous action are logged with `too_fast`. Scoring on the server needs the answer spec in each block and raw moves.
- The teacher key travels in the URL (audit F20). Moving it to a cookie breaks saved teacher links. Waiting for a go.
- `server.js` still holds all routes. Splitting it is planned after the items above.

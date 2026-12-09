# 5. Known limits we accepted for now

- Student identity in a room is a name, not a proof. A signed student token is proposed (audit F11) and not built.
- The competition score for graph and game blocks is sent by the browser (audit F12). Scoring on the server needs the answer spec in each block and raw moves from the client. Not built.
- The teacher key travels in the URL (audit F20). Moving it to a cookie breaks saved teacher links. Waiting for a go.
- `server.js` still holds all routes. Splitting it is planned after the items above.

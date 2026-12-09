# 4. Generated simulations are checked in a child process with a time limit

Status: accepted.

Context. Generated sims are arbitrary JavaScript. An endless loop in the checker froze the whole server.

Decision. `lib/simcheck.js` runs each check in a separate process with a stripped environment and a hard time limit. The worker also kills its own Chrome. Checks run one at a time.

Consequences. A bad sim cannot stall the server. The result (`verified`, `rounds`, `vnote`) is stored and shown to the teacher.

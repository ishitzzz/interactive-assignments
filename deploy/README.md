# Prepare a deploy without publishing it

Run `deploy/package.sh 180 /tmp/ia-build-180` from the private source repository.
The script packages a committed snapshot, writes `data/build.json`, and excludes
local data, SQLite and database files, environment files, and generated images.
It produces the build archive and matching Dockerfile locally. It does not
upload or deploy anything.

Do not publish the source bundle or any application data to a public repository.
Use an authorized private source for the Render service and preserve the last
known-good deployment for rollback. Auto-deploy stays off. After a manual deploy,
verify `/api/build` shows the intended build and commit before reporting it live.

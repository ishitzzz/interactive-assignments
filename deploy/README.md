# How build 180+ is deployed

The live site is built from the deploy repo `dijlastname-svg/ia-demo-host`, which holds every
code tarball plus its Dockerfile. A deploy is two steps:

1. `git archive --format=tar --prefix=./ HEAD | gzip -9 > 1-ia-code-<N>.tgz` in this repo, then
   add that file to the deploy repo next to the others. The deploy Dockerfile picks the
   highest-numbered `*-ia-code-<N>.tgz` itself, so no Dockerfile edit is needed per build.
2. Update the deploy repo's Dockerfile from `deploy/host-Dockerfile` when it changes, push, and
   start the deploy from the Render dashboard (auto-deploy stays off).

`deploy/host-Dockerfile` here is the same file as the deploy repo's Dockerfile as of build 180,
which adds chromium: the sim check drives the served page in a real headless Chrome, so the image
has to carry a browser.

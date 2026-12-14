# Deploying a build to Render (ia-demo-host)

Service: `srv-dcc5j6p5efls73afl50g` (free, image-based, `ghcr.io/dijlastname-svg/ia-demo-host:<n>`).
Live: https://ia-demo-host.onrender.com - confirm with `GET /api/build`.

## Order of work

1. Commit and push the code: `GIT_ASKPASS=/tmp/ia-git-askpass git push origin topic-drift`.
2. Package: `bash deploy/package.sh <n> /tmp/pkg<n>` -> `/tmp/pkg<n>/1-ia-code-<n>.tgz` + `Dockerfile`.
3. Copy both into `/tmp/iahost`, commit, push with the deploy key:
   `GIT_SSH_COMMAND="ssh -i ~/.ssh/ia_deploy_key -o StrictHostKeyChecking=no" git push origin main`.
   Leave the old tarballs in place; do not delete them.
4. Wait. The ghcr tag needs roughly 4-5 minutes before Render's validator will accept it.
   A second tarball pushed minutes after the first can leave the later image unbuilt, so one push per build.
5. Set the image on the Settings page (below). The deploy itself takes about 50 seconds once the image is accepted.
6. `curl -s https://ia-demo-host.onrender.com/api/build` must name the new build number before anything is called done.

## The Settings edit (the only step that touches the dashboard)

Go to `https://dashboard.render.com/web/srv-dcc5j6p5efls73afl50g/settings#image`.

The editable control is in the section headed **"Image"**, under the label **"Source"**: it shows a link to
`https://ghcr.io/dijlastname-svg/ia-demo-host` with the current tag beside it and an **Edit** button.
Click Edit; a modal headed **"Update Source"** opens with a field **"Image URL"** holding
`ghcr.io/dijlastname-svg/ia-demo-host:<n>`. Clear the field, type the whole URL again with the new tag (not just
the tag, so the validator re-checks it), then press the **Connect** button inside that modal.

The deploy then appears on the Deploys page as the new build number with trigger "Image updated" and takes about
50 seconds. This exact path set 356 -> 357 on December 14 2026.

A **"Deploy Hook"** field is also on this page with a masked value, so a hook exists. Revealing or using it has not
been tried; if it can be copied, one `POST` replaces this whole step.

## Two dead ends, do not spend time on them again

- The **Connect** button in the service header is not the image control. It opens a dropdown that lists the
  service's outbound IP addresses (74.220.52.0/24, 74.220.60.0/24).
- The **Manual Deploy** dropdown has exactly two items, "Deploy latest reference" and "Restart service".
  There is no image field in it.

Both were clicked and read on build 356->357 (December 14 2026); the screenshots are
`cloud-browser-20261214-062656.png` (Connect = IPs) and `cloud-browser-20261214-063042.png` (Manual Deploy items).

## If a deploy hook exists

A deploy hook URL would replace steps 5 and 6 with a single `POST`, but only worth taking if it is already
visible on the Settings page. Do not go hunting for it.

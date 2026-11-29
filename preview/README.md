# UI preview service

- Railway service `bed4book-ui-preview` (staging environment) builds this branch with `preview/Dockerfile`.
- `/app/` = `web/` from this branch; everything else is proxied to `STAGING_API` (the staging API and its database).
- Branch `ui/preview` = the top of the UI line. Claude-PC merges the newest top-of-line branch into it after every push (merge commit, no force-push).
- Never merged to base.

// The static Frame app (public/frame/assets/frame.js + frame.css) needs an HTML shell. It is served from this
// route instead of a static index.html (a static .html file in public/ was not served by this site once).
// The app only does something useful inside the admin page (/admin/frame), which hands it the data over
// postMessage; opened on its own it shows an empty local workspace and no site data.
import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

// Bump when public/frame is rebuilt so browsers fetch the new files.
const FRAME_VERSION = "20261206-1";

export const Route = createFileRoute("/frame-app")({
  server: {
    handlers: {
      GET: async () => {
        const html = `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>פריים</title>
<link rel="stylesheet" href="/frame/assets/frame.css?v=${FRAME_VERSION}" />
</head>
<body>
<div id="root"></div>
<script type="module" src="/frame/assets/frame.js?v=${FRAME_VERSION}"></script>
</body>
</html>`;
        return new Response(html, {
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
        });
      },
    },
  },
});

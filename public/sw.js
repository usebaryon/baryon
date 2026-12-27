// BARYON service worker: makes the site installable and keeps a page up when the network drops.
// Pages are always fetched fresh first; the copy here is only a fallback. Live data (/api) is never cached.
const VERSION = "baryon-v2";
const OFFLINE = "/offline";
const SHELL = [OFFLINE, "/icon.svg", "/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then(async (c) => {
        await c.addAll(SHELL);
        // the offline page's own styles and scripts, so it looks right with no network at all
        const html = await (await c.match(OFFLINE)).text();
        const files = [...new Set([...html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
        await Promise.all(files.map((f) => c.add(f).catch(() => {})));
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // pages: network first, then the last copy of that page, then the offline page
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(OFFLINE))),
    );
    return;
  }

  // build files carry a hash in their name, so a stored copy is never stale
  if (url.pathname.startsWith("/_next/static/") || /\.(?:png|svg|woff2)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(VERSION).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
  }
});

// A note from the desk: a trade, an error or a price alert.
self.addEventListener("push", (e) => {
  let n = {};
  try {
    n = e.data ? e.data.json() : {};
  } catch {
    // not ours to read: the plain title below still shows
  }
  e.waitUntil(
    self.registration.showNotification(n.title || "BARYON desk", {
      body: n.body || "",
      tag: n.tag || "baryon",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: typeof n.url === "string" && /^\/(?!\/)/.test(n.url) ? n.url : "/app" },
    }),
  );
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/app", self.location.origin);
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => {
      const there = open.find((c) => new URL(c.url).pathname === url.pathname);
      return there ? there.focus() : self.clients.openWindow(url.href);
    }),
  );
});

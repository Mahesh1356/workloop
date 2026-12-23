/* Workloop browser push handler.
 * Loaded by the app service worker with importScripts('/sw-push.js'), or
 * registered on its own when no app service worker exists.
 * Payload (JSON): { id, title, body, url, tag }
 */
(function () {
  if (self.__workloopPush) return;
  self.__workloopPush = true;

  function sameOriginUrl(u) {
    try {
      var url = new URL(u || "/inbox", self.location.origin);
      return url.origin === self.location.origin ? url.href : self.location.origin + "/inbox";
    } catch {
      return self.location.origin + "/inbox";
    }
  }

  self.addEventListener("push", function (event) {
    var data = {};
    try {
      data = event.data ? event.data.json() : {};
    } catch {
      data = { title: "Workloop", body: event.data ? event.data.text() : "" };
    }
    var title = String(data.title || "Workloop").slice(0, 120);
    var url = sameOriginUrl(data.url);
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
        // A focused Workloop tab already shows the toast and plays the sound.
        var focused = list.some(function (c) {
          return c.focused && c.visibilityState === "visible";
        });
        list.forEach(function (c) {
          c.postMessage({ type: "workloop:push", id: data.id, url: url });
        });
        if (focused && data.tag !== "workloop:test") return;
        return self.registration.showNotification(title, {
          body: String(data.body || "").slice(0, 240),
          icon: "/icon-192.png",
          badge: "/badge-96.png",
          tag: data.tag || data.id || "workloop",
          renotify: true,
          data: { url: url },
        });
      }),
    );
  });

  self.addEventListener("notificationclick", function (event) {
    event.notification.close();
    var url = sameOriginUrl(event.notification.data && event.notification.data.url);
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
        for (var i = 0; i < list.length; i++) {
          var c = list[i];
          if (new URL(c.url).origin === self.location.origin && "focus" in c) {
            // The app routes in place (no full reload) when it gets this message.
            c.postMessage({ type: "workloop:open", url: url });
            return c.focus();
          }
        }
        return self.clients.openWindow(url);
      }),
    );
  });

  // Standalone registration (no app service worker): take over right away.
  if (self.location.pathname === "/sw-push.js") {
    self.addEventListener("install", function () {
      self.skipWaiting();
    });
    self.addEventListener("activate", function (event) {
      event.waitUntil(self.clients.claim());
    });
  }
})();

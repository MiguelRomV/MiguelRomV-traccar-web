const eventName = "vigilateh-session-revoked";
let revoked = false;

// Observe native fetch calls too; response bodies remain available to callers.
export function installSessionObserver() {
  const original = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const response = await original(...args);
    const url = new URL(response.url, window.location.href);
    if (
      response.status === 401 &&
      url.origin === window.location.origin &&
      url.pathname.startsWith("/api/")
    ) {
      void response
        .clone()
        .json()
        .catch(() => ({}))
        .then((body) => {
          if (body.error === "session_revoked") {
            if (!revoked) {
              revoked = true;
              window.dispatchEvent(new Event(eventName));
            }
          } else if (
            !revoked &&
            url.pathname !== "/api/session" &&
            window.location.pathname !== "/login"
          ) {
            window.location.assign("/login");
          }
        });
    }
    return response;
  };
}
export { eventName };

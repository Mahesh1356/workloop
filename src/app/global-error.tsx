"use client";

import { useEffect } from "react";

/** Last-resort boundary: replaces the root layout, so it owns <html>/<body> and uses inline styles only (WL-77). */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="en">
      <body
        style={{ fontFamily: "system-ui, sans-serif", margin: 0, display: "grid", placeItems: "center", minHeight: "100vh", padding: 16, textAlign: "center" }}
      >
        <main>
          <h1 style={{ fontSize: 20 }}>Something went wrong</h1>
          <p style={{ color: "#555", fontSize: 14 }}>Workloop hit an unexpected problem. Your work is saved on the server.</p>
          {error.digest ? <p style={{ color: "#888", fontSize: 12 }}>Reference: {error.digest}</p> : null}
          <button onClick={() => retry()} style={{ padding: "8px 16px", borderRadius: 8, cursor: "pointer" }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}

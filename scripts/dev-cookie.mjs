// Sign in against the local dev server and print the session cookie (for screenshots).
// Usage: node scripts/dev-cookie.mjs [email] [password] > /tmp/cookie.txt
const base = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
const email = process.argv[2] ?? "owner@example.com";
const password = process.argv[3] ?? "password1234";
const res = await fetch(`${base}/api/v1/auth/sign-in`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password }) });
if (!res.ok) { console.error(res.status, await res.text()); process.exit(1); }
console.log(res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "));

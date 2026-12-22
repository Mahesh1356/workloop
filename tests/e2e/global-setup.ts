import { admin } from "../helpers/users";

/**
 * Make sure the app is past first-run setup so journeys don't get redirected:
 * an Owner exists and the workspace is onboarded. On a dev database this is a no-op.
 */
export default async function globalSetup() {
  const base = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
  const status = await fetch(`${base}/api/v1/setup/status`).then((r) => r.json()).catch((e) => {
    throw new Error(`Workloop is not reachable at ${base} (${(e as Error).message}). Start it with \`npm run dev\`.`);
  });
  if (!status.configured || !status.database) throw new Error(`Workloop is not configured: ${JSON.stringify(status)}`);
  if (!status.hasOwner) {
    const email = `e2e-owner-${Date.now()}@test.workloop.dev`;
    const { data, error } = await admin.auth.admin.createUser({ email, password: "e2e-password-123", email_confirm: true });
    if (error || !data.user) throw error ?? new Error("could not create owner");
    const p = await admin.from("profiles").insert({ user_id: data.user.id, email, display_name: "E2E Owner", workspace_role: "owner" });
    if (p.error) throw p.error;
  }
  if (!status.onboarded) {
    const u = await admin.from("workspace_settings").update({ onboarded: true }).eq("id", 1);
    if (u.error) throw u.error;
  }
  // Workspace-wide two-step requirement would block every fresh test user.
  await admin.from("workspace_settings").update({ require_mfa: false }).eq("id", 1).eq("require_mfa", true);
}

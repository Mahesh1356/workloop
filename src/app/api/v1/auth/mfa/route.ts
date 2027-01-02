import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";

/** List my two-step factors. */
export const GET = route({ allowAal1: true }, async ({ db, user }) => {
  const { data, error } = await db.auth.mfa.listFactors();
  if (error) throw new ApiError("internal", error.message);
  // Levels come from the verified token and the verified factor list, not the session cookie's user object.
  const verified = (data?.all ?? []).some((f) => f.status === "verified");
  return {
    factors: (data?.all ?? []).filter((f) => f.factor_type === "totp").map((f) => ({ id: f.id, status: f.status, friendlyName: f.friendly_name, createdAt: f.created_at })),
    currentLevel: user.aal,
    nextLevel: verified ? "aal2" : "aal1",
  };
});

/** Start enrolling an authenticator app; returns the QR code (SVG data) and secret. */
export const POST = route({ allowAal1: true }, async ({ db }) => {
  const { data: existing } = await db.auth.mfa.listFactors();
  for (const f of existing?.all ?? []) {
    if (f.status === "unverified") await db.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: `Workloop ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) throw new ApiError("bad_request", error?.message ?? "Could not start two-step setup");
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri };
});

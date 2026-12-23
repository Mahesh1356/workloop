import "server-only";
import { ApiError } from "@/lib/api/errors";
import { UpdateError } from "@/lib/server/github-update";

/** GitHub's answer, as a readable API error. */
export async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof UpdateError) throw new ApiError(e.status === 409 ? "conflict" : "bad_request", e.message);
    throw e;
  }
}

/** GitHub's form for a new fine-grained token, filled in with what Workloop needs: Actions write, nothing else. */
export function tokenFormUrl(repo: string | null): string {
  const q = new URLSearchParams({
    name: "Workloop updates",
    description: "Lets Workloop start the Update Workloop workflow in this repository. Choose only your Workloop repository.",
    expires_in: "366",
    actions: "write",
  });
  if (repo) q.set("target_name", repo.split("/")[0]!);
  return `https://github.com/settings/personal-access-tokens/new?${q.toString()}`;
}

import "server-only";
import { ApiError } from "@/lib/api/errors";
import { UpdateError } from "@/lib/server/github-update";

/** GitHub's answer, as a readable API error. */
export async function guard<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof UpdateError) throw new ApiError(e.status === 409 ? "conflict" : "bad_request", e.message, e.details);
    throw e;
  }
}

/**
 * GitHub's form for a new fine-grained token, filled in with what Workloop needs: Actions write to
 * start updates, and Contents and Workflows write so it can add the "Update Workloop" workflow file
 * when the repository doesn't have it. Nothing else.
 */
export function tokenFormUrl(repo: string | null): string {
  const q = new URLSearchParams({
    name: "Workloop updates",
    description: "Lets Workloop add and start the Update Workloop workflow in this repository. Choose only your Workloop repository.",
    expires_in: "366",
    actions: "write",
    contents: "write",
    workflows: "write",
  });
  if (repo) q.set("target_name", repo.split("/")[0]!);
  return `https://github.com/settings/personal-access-tokens/new?${q.toString()}`;
}

import { config } from "dotenv";
config({ path: ".env.test" });

export const BASE_URL = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SECRET_KEY = process.env.SUPABASE_SECRET_KEY!;
export const PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY!;

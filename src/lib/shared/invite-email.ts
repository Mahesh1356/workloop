import { email } from "./schemas";

export const MAX_INVITE_EMAILS = 10;

export type InviteEmailResult =
  | { email: string; sent: true }
  | { email: string; sent: false; link: string };

export function parseInviteEmails(value: string) {
  const addresses = [...new Set(value.toLowerCase().split(/[\s,;]+/).filter(Boolean))];
  return { addresses, invalid: addresses.filter((address) => !email.safeParse(address).success) };
}

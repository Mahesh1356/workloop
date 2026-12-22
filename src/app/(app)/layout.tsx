import { AppShell } from "@/components/app/shell/app-shell";
import { ServiceWorkerRegister } from "@/components/settings/sw-register";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell><ServiceWorkerRegister />{children}</AppShell>;
}

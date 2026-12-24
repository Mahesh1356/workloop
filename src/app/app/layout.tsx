import type { Metadata, Viewport } from "next";

/**
 * Pages made for the Workloop phone app's WebView. Nothing on the site links
 * here; search engines are told to skip them, and every page still needs a
 * signed-in person with access, like the rest of Workloop.
 */
export const metadata: Metadata = {
  title: "Workloop",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function AppOnlyLayout({ children }: LayoutProps<"/app">) {
  return <div className="flex h-dvh flex-col bg-background">{children}</div>;
}

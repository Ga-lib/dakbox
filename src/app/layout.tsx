import "@fontsource-variable/archivo/wdth.css";
import type { Metadata, Viewport } from "next";
import { appUrl } from "@/lib/env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: { default: "Dakbox: a letterbox for your website's forms", template: "%s | Dakbox" },
  description: "Point any HTML form at a Dakbox link and read the messages in one inbox. No server needed. Free for 50 messages a month.",
  openGraph: { siteName: "Dakbox", type: "website" },
};

export const viewport: Viewport = { themeColor: "#cc1f1a" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

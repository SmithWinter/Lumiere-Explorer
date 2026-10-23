import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";

import { WikiQueryProvider } from "@/components/wiki-query-provider";
import { WikiToaster } from "@/components/wiki-toaster";
import "./globals.css";
import "./styles/01-documents.css";
import "./styles/02-drive-surfaces.css";
import "./styles/03-workspace-base.css";
import "./styles/04-finder.css";
import "./styles/05-upload.css";
import "./styles/06-explorer-header.css";
import "./styles/07-settings-profile.css";
import "./styles/08-login.css";
import "./styles/09-desktop-shell.css";
import "./styles/10-finder-geometry.css";
import "./styles/11-terminal-admin.css";
import "./styles/12-trash.css";
import "./styles/13-login-notifications.css";
import "./styles/14-windows.css";
import "./styles/15-bootloader.css";
import "./styles/16-landing.css";
import "./styles/17-reader-cards.css";
import "./styles/18-totp.css";

const geist = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Lumiere Explorer",
  description: "Kho tri thức nội bộ để lưu, tìm và đọc lại các tệp Archify trong thư mục.",
  icons: {
    icon: "/lumiere-explorer-icon.png",
    apple: "/lumiere-explorer-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" suppressHydrationWarning>
      <head>
        <Script id="theme-bootstrap" strategy="beforeInteractive">
          {`(() => {
  try {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.style.colorScheme = "dark";
  } catch {
    document.documentElement.dataset.theme = "dark";
  }
})();`}
        </Script>
      </head>
      <body className={`${geist.variable} ${geistMono.variable}`}>
        <WikiQueryProvider>{children}</WikiQueryProvider>
        <WikiToaster offset="24px" mobileOffset="20px" />
      </body>
    </html>
  );
}

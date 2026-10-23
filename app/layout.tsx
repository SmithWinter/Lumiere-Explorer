import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";

import { WikiQueryProvider } from "@/components/wiki-query-provider";
import { WikiToaster } from "@/components/wiki-toaster";
// Tokens and reset first. styles/index.css lists every stylesheet in cascade order:
// later files intentionally override earlier ones, so do not sort them.
import "./globals.css";
import "./styles/index.css";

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

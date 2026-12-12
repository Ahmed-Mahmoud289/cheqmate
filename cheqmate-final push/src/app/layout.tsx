import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CheqMate — Smart Receipt & Bill Splitter",
  description:
    "Snap a receipt photo, speak or type who ordered what, and split tax & service charges fairly.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CheqMate",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport: Viewport = {
  themeColor: "#F7F2EA",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans min-h-dvh bg-[#F7F2EA] text-[#1C1917] antialiased selection:bg-[#E85D04]/20 selection:text-[#9A3412]">
        {children}
      </body>
    </html>
  );
}

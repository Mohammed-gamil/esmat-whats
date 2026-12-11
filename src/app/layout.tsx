import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WhatsApp Automation Platform",
  description: "WhatsApp Bulk Automation, Live Inbox & AI Auto-Reply Platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-[#0b141a] text-[#e9edef] min-h-screen antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}

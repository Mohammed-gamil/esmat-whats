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
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem('wa_ui_theme')==='dark'){document.documentElement.setAttribute('data-theme','dark');}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-screen antialiased bg-[var(--wa-app-bg)] text-[var(--wa-ink)]" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "@fontsource-variable/geist/index.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Folio | Chat with your files",
  description: "Ask questions about your documents, audio and video.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

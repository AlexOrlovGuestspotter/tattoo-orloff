import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tattoo Orloff",
  description: "Custom tattoos by Aleksei Orlov. Share your idea — we'll create your design and arrange your appointment together.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}

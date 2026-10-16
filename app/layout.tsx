import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tattoo Orloff — A little strange. Very you.",
  description: "Custom blackwork, considered ideas and a little beautiful weirdness.",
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

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tattoo Orloff — Твоя идея. Твоя татуировка.",
  description: "Индивидуальные татуировки Алексея Орлова. Расскажи свою идею — вместе создадим эскиз и выберем дату сеанса.",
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
    <html lang="ru">
      <body className="antialiased">{children}</body>
    </html>
  );
}

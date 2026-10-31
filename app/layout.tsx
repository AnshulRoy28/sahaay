import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sahaay · A little curiosity, a world of learning",
  description: "Your classroom's friendly, textbook-grounded companion. Ask, explore, and learn in Hindi and English.",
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

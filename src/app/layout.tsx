import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo" });

export const metadata: Metadata = {
  title: "Clipmat: cut YouTube videos into reels",
  description: "Paste a YouTube link and get its most replayed moments as 15, 30, 45 or 60 second clips in any frame size.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="min-h-dvh bg-mat font-sans text-chalk antialiased">
        <header className="mx-auto flex max-w-6xl items-center px-5 py-5 sm:px-8">
          <Link href="/" className="text-xl font-extrabold tracking-tight [font-stretch:115%]">
            Clipmat
          </Link>
        </header>
        {children}
      </body>
    </html>
  );
}

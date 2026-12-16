import type { Metadata } from "next";
import { Archivo, Playfair_Display } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/nav";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo" });
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair" });

export const metadata: Metadata = {
  title: { default: "STC Men's & Women's Nights", template: "%s · STC Men's & Women's Nights" },
  description: "Schedules, standings and results for club tennis leagues",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${playfair.variable}`}>
      <body className="flex flex-col">
        <Nav />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <footer className="mt-12 border-t border-gold/40 bg-court-dark py-6 text-center text-xs text-white/60">
          <span className="font-display text-sm text-white/80">STC Men&apos;s &amp; Women&apos;s Nights</span> · Schedules, standings and results for club team tennis
        </footer>
      </body>
    </html>
  );
}

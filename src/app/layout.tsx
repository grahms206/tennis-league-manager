import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";
import { Nav } from "@/components/nav";

const archivo = Archivo({ subsets: ["latin"], variable: "--font-archivo" });

export const metadata: Metadata = {
  title: { default: "STC Leagues", template: "%s · STC Leagues" },
  description: "Schedules, standings and results for club tennis leagues",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>
        <Nav />
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}

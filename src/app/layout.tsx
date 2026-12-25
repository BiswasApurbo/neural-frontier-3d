import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque } from "next/font/google";
import { MotionAttribute } from "@/components/MotionAttribute";
import "./globals.css";

const display = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], display: "swap" });
const text = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin"],
  display: "swap",
  // Next.js has no size metrics for this font, so it cannot build a matching fallback.
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: { default: "Neural Frontier 3D", template: "%s | Neural Frontier 3D" },
  description:
    "An interactive 3D machine-learning textbook. Eight places to explore, each running the real algorithm in your browser.",
};

export const viewport: Viewport = { themeColor: "#0b1418", colorScheme: "dark" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} antialiased`}>
      <body>
        <MotionAttribute />
        {children}
      </body>
    </html>
  );
}

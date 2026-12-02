import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Nav from "@/components/nav";
import { NotificationProvider } from "@/components/notifications";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// Light theme only (adds <meta name="color-scheme" content="light">).
export const viewport: Viewport = {
  colorScheme: "light",
};

export const metadata: Metadata = {
  title: "IoT Dashboard",
  description: "Gate status and sensor readings",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-slate-100">
        <NotificationProvider>
          <Nav />
          {children}
        </NotificationProvider>
      </body>
    </html>
  );
}

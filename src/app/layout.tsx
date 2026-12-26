import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ClerkProvider } from "@/services/clerk/components/ClerkProvider";
import { IdentityProvider } from "@/services/identity/components/IdentityProvider";
import { Toaster } from "@/components/ui/sonner";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "KORE Standards | Jobs in Uganda",
  description: "Find jobs in Uganda by district, city, experience and work arrangement.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased font-sans dark`}
      >
        <IdentityProvider>
          <ClerkProvider>
            {children}
            <Toaster />
          </ClerkProvider>
        </IdentityProvider>
      </body>
    </html>
  );
}

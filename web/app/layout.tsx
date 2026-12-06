import "./globals.css";
import type { Metadata } from "next";
import { AuthProvider } from "@/components/shell";
import { ToastProvider } from "@/components/ui";

export const metadata: Metadata = {
  title: "Bookwyrm",
  description: "AI-guided Socratic reading review for high school English and social studies.",
  icons: { icon: "/icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr">Skip to content</a>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClipMesh — Instant Cross-Device Clipboard",
  description:
    "Discover nearby devices, pair with one tap or QR code, and sync text, links, images, & files in real time over WebRTC.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/clipmesh.svg",
    apple: "/icons/clipmesh.svg",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F7FB" },
    { media: "(prefers-color-scheme: dark)", color: "#0B0E14" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem('clipmesh_theme');
                  var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                  if (stored === 'dark' || (!stored && prefersDark)) {
                    document.documentElement.classList.add('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="font-sans antialiased selection:bg-blue-500/20">
        <a href="#main-content" className="skip-link">
          Skip to Main Content
        </a>
        {children}
      </body>
    </html>
  );
}

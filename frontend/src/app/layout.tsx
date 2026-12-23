import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClipMesh — Cross-Device Clipboard",
  description:
    "Discover nearby devices, pair with a verification code, and sync text, links, images, & files over WebRTC.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/clipmesh.svg",
    apple: "/icons/clipmesh.svg",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5F4EE" },
    { media: "(prefers-color-scheme: dark)", color: "#161613" },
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
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var stored = localStorage.getItem('clipmesh_theme');
                  if (stored === 'dark') {
                    document.documentElement.classList.add('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="antialiased selection:bg-[#D94F26]/20 selection:text-[#252621] dark:selection:text-[#F2F1EA]">
        <a href="#main-content" className="skip-link">
          Skip to Main Content
        </a>
        {children}
      </body>
    </html>
  );
}

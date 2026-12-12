import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://cinemate-shubham.vercel.app'),
  title: 'CineMate — Luxury OTT Watchlist & Curator',
  description: 'Personal OTT Curator, Watched Vault & Taste DNA',
  manifest: '/manifest.json',
  openGraph: {
    title: 'CineMate — Personal OTT Curator',
    description: 'Luxury Dark Cinema OTT Watchlist, Watched Vault & Taste DNA',
    url: 'https://cinemate-shubham.vercel.app',
    siteName: 'CineMate',
    type: 'website',
    images: [
      {
        url: '/og-image.png?v=a4',
        width: 1200,
        height: 630,
        alt: 'CineMate — Personal OTT Curator, Watched Vault & Taste DNA'
      }
    ]
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CineMate — Personal OTT Curator',
    description: 'Luxury Dark Cinema OTT Watchlist, Watched Vault & Taste DNA',
    images: ['/og-image.png?v=a4']
  },
  icons: {
    icon: [
      { url: '/favicon.png?v=a4', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png?v=a4', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png?v=a4', sizes: '512x512', type: 'image/png' }
    ],
    shortcut: '/favicon.png?v=a4',
    apple: [{ url: '/apple-touch-icon.png?v=a4', sizes: '180x180', type: 'image/png' }]
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'CineMate'
  }
};

export const viewport: Viewport = {
  themeColor: '#0B0D14',
  width: 'device-width',
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
        />
      </head>
      <body className="min-h-dvh font-sans text-[16px] leading-relaxed text-zinc-100 cinema-ambient cinema-grain selection:bg-gold/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}

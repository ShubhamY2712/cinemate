import type { Metadata, Viewport } from 'next';
import { Playfair_Display, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-playfair',
  display: 'swap'
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jakarta',
  display: 'swap'
});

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
        url: '/og-image.png',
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
    images: ['/og-image.png']
  },
  icons: {
    icon: [
      { url: '/favicon.png', sizes: '32x32', type: 'image/png' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' }
    ],
    shortcut: '/favicon.png',
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }]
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
    <html lang="en" className={`dark ${playfair.variable} ${jakarta.variable}`}>
      <body className="min-h-dvh font-sans text-[16px] leading-relaxed text-zinc-100 cinema-ambient cinema-grain selection:bg-gold/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}

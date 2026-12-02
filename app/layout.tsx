import type { Metadata, Viewport } from 'next';
import './globals.css';

const name = process.env.NEXT_PUBLIC_PANEL_NAME?.trim() || 'cmnty';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#09090B' },
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
  ],
};

export const metadata: Metadata = {
  title: {
    default: `${name} — GitHub Server Panel`,
    template: `%s | ${name}`,
  },
  description: 'Panel untuk menjalankan dan mengelola bot lewat GitHub Actions.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="dark" suppressHydrationWarning>
      <body
        className="font-sans antialiased bg-white text-zinc-950 dark:bg-[#09090B] dark:text-zinc-100 selection:bg-zinc-900 selection:text-white dark:selection:bg-zinc-100 dark:selection:text-zinc-950"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}

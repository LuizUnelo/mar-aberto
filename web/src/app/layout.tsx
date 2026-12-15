import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Mar Aberto · ES e RJ',
  description: 'Temperatura da água, clorofila, correntes, vento e ondas no litoral do Espírito Santo e do Rio de Janeiro.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0b1218' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="noite">
      <body>{children}</body>
    </html>
  );
}

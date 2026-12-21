import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: 'Menstrual Care AI | Your cycle, clearly', description: 'A private place to record your cycle and understand your history.' };
export default function Layout({ children }: Readonly<{children: React.ReactNode}>) { return <html lang="en"><body>{children}</body></html>; }

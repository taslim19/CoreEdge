import './globals.css';
import './polish.css';
import './cobalt.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'VoltEdge | Media hosting for developers',
    description: 'Upload images and videos up to 2 GB, share a direct link, or connect your application with the VoltEdge API.',
    other: {
        'page-type': 'software',
        'site-kind': 'software',
    },
};

import { Analytics } from "@vercel/analytics/react"
import Script from "next/script";
import ClientLayout from "./ClientLayout";

export default function RootLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    return (
        <html lang="en" data-type="software" data-radius="sharp" data-buttons="solid">
            <head>
                <link rel="preload" href="/fonts/Inter-Variable.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
            </head>
            <body>
                <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
                <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" />
                <ClientLayout>
                    {children}
                </ClientLayout>
                <Analytics />
            </body>
        </html>
    );
}

'use client';

import { useEffect } from 'react';
import { MotionConfig } from 'framer-motion';

export default function ClientLayout({ children }: { children: React.ReactNode }) {
    useEffect(() => {
        const tg = (window as any).Telegram?.WebApp;
        if (!tg) return;

        tg.ready();
        tg.expand();
        if (tg.setHeaderColor) tg.setHeaderColor('bg_color');
        if (tg.setBackgroundColor) tg.setBackgroundColor('bg_color');
        document.body.classList.add('telegram-app');
    }, []);

    return (
        <MotionConfig reducedMotion="user">
            <a className="skip-link" href="#main-content">Skip to content</a>
            {children}
        </MotionConfig>
    );
}

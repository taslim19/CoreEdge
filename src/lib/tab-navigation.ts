import type { KeyboardEvent } from 'react';

/** Keyboard navigation for the existing, automatically activated tab lists. */
export function handleTabKeyDown(event: KeyboardEvent<HTMLElement>): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;

    const { key, currentTarget } = event;
    const vertical = currentTarget.getAttribute('aria-orientation') === 'vertical';
    const arrowKeys = vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (!['Home', 'End', ...arrowKeys].includes(key)) return;

    const tabs = Array.from(currentTarget.querySelectorAll<HTMLElement>('[role="tab"]'))
        .filter((tab) => !tab.matches(':disabled, [aria-disabled="true"], [hidden]'));
    if (tabs.length === 0) return;

    const active = event.target instanceof Element
        ? event.target.closest<HTMLElement>('[role="tab"]')
        : null;
    const index = tabs.findIndex((tab) => tab === active);
    if (index === -1) return;

    const rtl = window.getComputedStyle(currentTarget).direction === 'rtl';
    let next: number;
    if (key === 'Home') next = 0;
    else if (key === 'End') next = tabs.length - 1;
    else {
        let step = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
        if (rtl && (key === 'ArrowLeft' || key === 'ArrowRight')) step *= -1;
        next = (index + step + tabs.length) % tabs.length;
    }

    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
}

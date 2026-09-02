import { useEffect, useRef } from 'react';

export default function useScrollReveal(deps = []) {
    const containerRef = useRef(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return undefined;

        const targets = container.querySelectorAll('[data-reveal]');
        if (!('IntersectionObserver' in window) || !targets.length) {
            targets.forEach((element) => element.classList.add('wc-revealed'));
            return undefined;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        entry.target.classList.add('wc-revealed');
                        observer.unobserve(entry.target);
                    }
                });
            },
            { threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
        );

        targets.forEach((element) => observer.observe(element));
        return () => observer.disconnect();
        // The caller controls when filtered card targets are re-observed.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps);

    return containerRef;
}

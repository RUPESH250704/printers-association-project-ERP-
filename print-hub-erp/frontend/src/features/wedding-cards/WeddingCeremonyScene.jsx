import React, { useEffect, useRef } from 'react';


export default function WeddingCeremonyScene({ className }) {
    const containerRef = useRef(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return undefined;

        let cancelled=false;
        let dispose;
        const load=()=>import('./mountScene').then(({mountScene})=>{
            if(!cancelled)dispose=mountScene(container);
        }).catch(()=>{/* The decorative background is optional on devices without WebGL. */});
        const idle=typeof window.requestIdleCallback==='function';
        const task=idle?window.requestIdleCallback(load,{timeout:500}):setTimeout(load,16);
        return ()=>{
            cancelled=true;
            if(idle)window.cancelIdleCallback(task);
            else clearTimeout(task);
            dispose?.();
        };
    }, []);

    return <div ref={containerRef} className={className} aria-hidden="true" />;
}

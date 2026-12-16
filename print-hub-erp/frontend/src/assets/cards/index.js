import { useEffect, useState } from 'react';
import api from '../../services/api';

export function usePrivateCarousel() {
    const [images, setImages] = useState([]);
    useEffect(() => {
        const controller = new AbortController();
        const urls = [];
        const requests = Array.from({ length: 7 }, (_, index) =>
            api.get('/catalog/previews/' + (index + 1), { responseType: 'blob', signal: controller.signal }));
        Promise.allSettled(requests).then(results => {
            if (controller.signal.aborted) return;
            for (const result of results) {
                if (result.status === 'fulfilled') urls.push(URL.createObjectURL(result.value));
            }
            setImages(urls);
        });
        return () => {
            controller.abort();
            urls.forEach(url => URL.revokeObjectURL(url));
        };
    }, []);
    return images;
}

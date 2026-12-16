export async function presentationCard({ id, title, category, description, image }) {
    const card = { id, title, category, description, image: '' };
    if (!image) return card;
    if (!/^data:image\/(?:jpeg|png|gif|webp);base64,/i.test(image))
        throw new Error('Choose a JPEG, PNG, GIF or WebP preview for ' + title + '.');
    card.image = await rasterizePreview(image);
    return card;
}

// Callers supply validated data images or the object URLs from the staff-only carousel.
export async function rasterizePreview(url) {
    const source = new Image();
    source.src = url;
    await source.decode();
    const scale = Math.min(1, 640 / Math.max(source.naturalWidth, source.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
}

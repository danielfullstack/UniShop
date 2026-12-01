export const maxImageBytes = 5 * 1024 * 1024;
export const maxDimension = 4096;
export const maxPixels = maxDimension ** 2;
export const formats = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export function isImageType(type) {
    return Object.values(formats).includes(type);
}

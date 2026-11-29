/** The address when it is an http or https link, else `undefined`, so a `javascript:` or `data:` address never becomes a link. */
export function webLinkOf(value: string | null): string | undefined {
  if (value === null) return undefined
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}

/** A file size as a person reads it, such as `340 KB`. */
export function fileSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

const RASTER_IMAGES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp'])

/** Whether a browser can show the file inline as a picture. */
export const isPreviewImage = (mime: string): boolean => RASTER_IMAGES.has(mime)

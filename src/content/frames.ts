/**
 * The preview for choosing photos: every photo still missing shows an empty frame that says which one goes
 * there. Built with PUBLIC_PHOTO_FRAMES=1. The live site shows a drawing instead, or nothing.
 */
export const showFrames = import.meta.env.PUBLIC_PHOTO_FRAMES === '1';

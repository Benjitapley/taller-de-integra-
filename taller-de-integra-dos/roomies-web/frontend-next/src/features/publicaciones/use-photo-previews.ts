"use client";

import { useEffect, useState } from "react";

/** Each effect owns its URLs; Strict Mode cleanup cannot invalidate the next setup. */
export function usePhotoPreviews(files: File[]) {
  const [photos, setPhotos] = useState<{ file: File; url: string }[]>([]);
  useEffect(() => {
    const next = files.map(file => ({ file, url: URL.createObjectURL(file) }));
    // Synchronize the browser resource after setup, including Strict Mode remounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPhotos(next);
    return () => next.forEach(photo => URL.revokeObjectURL(photo.url));
  }, [files]);
  return photos;
}

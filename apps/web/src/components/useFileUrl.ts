import { useEffect, useState } from 'react';
import { fileUrl } from '@weave/store/files';

/** An object URL for a stored attachment or image, or null while loading (or if it is missing). */
export function useFileUrl(id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (id) void fileUrl(id).then((u) => live && setUrl(u));
    return () => {
      live = false;
    };
  }, [id]);
  return url;
}

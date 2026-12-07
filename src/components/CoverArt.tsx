import React, { useEffect, useState } from 'react';

interface CoverArtProps {
  src?: string;
  alt: string;
  className?: string;
  fallback: React.ReactNode;
}

/** Displays cover artwork and falls back gracefully when the source is missing or broken. */
export function CoverArt({ src, alt, className, fallback }: CoverArtProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setFailed(true)}
    />
  );
}

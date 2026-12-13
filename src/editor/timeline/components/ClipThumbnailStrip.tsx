/*
 * Copyright (c) 2026 iTVT Poland Group / ReVideeo Authors
 * Licensed under the European Union Public Licence v1.2 (EUPL-1.2)
 * See LICENSE file in the project root for full license information.
 */

interface ClipThumbnailStripProps {
  clipId: string;
  thumbnails: string[];
  trimStart: number;
  trimEnd: number;
}

export const ClipThumbnailStrip = ({ clipId, thumbnails, trimStart, trimEnd }: ClipThumbnailStripProps) => {
  if (thumbnails.length === 0) return null;
  // A still picture has one thumbnail, repeated along the clip.
  if (thumbnails.length === 1) {
    return <div data-still className="pointer-events-none absolute inset-0 bg-left bg-repeat-x" style={{ backgroundImage: `url(${thumbnails[0]})`, backgroundSize: 'auto 100%' }} />;
  }
  return (
    // No transform or opacity: each would be one more thing to composite for every clip, every frame.
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <div className="flex h-full" style={{ width: `${100 / (trimEnd - trimStart)}%`, marginLeft: `-${(trimStart / (trimEnd - trimStart)) * 100}%` }}>
        {thumbnails.map((thumbnail, index) => (
          <img key={`${clipId}-thumbnail-${index}`} src={thumbnail} alt="" className="h-full min-w-0 flex-1 object-cover" />
        ))}
      </div>
    </div>
  );
};

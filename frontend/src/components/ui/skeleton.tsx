import type { CSSProperties } from "react";

export function Skeleton({
  width,
  height,
  className = "",
}: {
  width?: string;
  height?: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`skeleton ${className}`}
      style={{ "--skeleton-width": width, "--skeleton-height": height } as CSSProperties}
    />
  );
}

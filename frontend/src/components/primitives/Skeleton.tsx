interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className = "h-4 w-24" }: SkeletonProps) {
  return <span aria-hidden="true" className={`skeleton-bar ${className}`} />;
}

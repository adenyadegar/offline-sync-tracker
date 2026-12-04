import { categoryLook } from '../lib/categories';

/** A category's icon in its colour: the first thing the eye finds in a list. */
export function CategoryAvatar({ category, size = 38 }: { category: string; size?: number }) {
  const look = categoryLook(category);
  return (
    <span
      className="cat-avatar"
      style={{ '--cat': look.color, width: size, height: size } as React.CSSProperties}
      aria-hidden="true"
    >
      <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d={look.icon} />
      </svg>
    </span>
  );
}

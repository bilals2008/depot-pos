export function Logo({ className }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <circle cx="12" cy="12" r="3.6" fill="currentColor" />
      <ellipse
        cx="12"
        cy="12"
        rx="10.4"
        ry="4.6"
        stroke="currentColor"
        strokeWidth="1.3"
        opacity="0.55"
        transform="rotate(-28 12 12)"
      />
      <circle cx="20.1" cy="7.4" r="1.5" fill="currentColor" opacity="0.85" />
    </svg>
  );
}

export default function CheqMateLogo({ className = "h-10 w-10" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="#E85D04" />
      {/* Left torn receipt half */}
      <path d="M14 14h15l-2 6 3 6-3 6 3 6-2 10-4-2-5 2-5-2V14z" fill="#FFFDF9" />
      <rect x="18" y="21" width="7" height="2.5" rx="1.2" fill="#1C1917" opacity="0.78" />
      <rect x="18" y="27" width="6" height="2.5" rx="1.2" fill="#78716C" opacity="0.6" />
      <rect x="18" y="33" width="5" height="2.5" rx="1.2" fill="#78716C" opacity="0.45" />
      {/* Right torn receipt half (shifted) */}
      <path d="M36 16h14v34l-5-2-5 2-4-2 2-10-3-6 3-6-3-6 1-4z" fill="#FFFDF9" opacity="0.96" />
      <rect x="40" y="24" width="6" height="2.5" rx="1.2" fill="#E85D04" />
      <rect x="40" y="30" width="6" height="2.5" rx="1.2" fill="#E85D04" />
      <rect x="40" y="36" width="5" height="2.5" rx="1.2" fill="#1C1917" opacity="0.7" />
    </svg>
  );
}

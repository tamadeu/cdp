/** Dois cadastros que se sobrepõem e viram um. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <circle cx="8.5" cy="12" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="15.5" cy="12" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 6.52a6.5 6.5 0 0 1 0 10.96 6.5 6.5 0 0 1 0-10.96Z" fill="currentColor" />
    </svg>
  );
}

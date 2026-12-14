// Silhueta própria de um peixe-de-bico (marlim): corpo, bico, nadadeira dorsal alta e cauda em meia-lua.
export default function MarlinIcon({ size = 22, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 24" fill="none" className={className} aria-hidden>
      <path d="M1 12.5 L14 11.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <path
        d="M13 11.4 C17 8.6 24 8 31 9.4 C34 10 36.6 10.8 38.6 11.6 L44.5 5.2 C44 8.6 43.2 10.6 42.2 12 C43.2 13.4 44 15.4 44.5 18.8 L38.6 12.6 C36.4 13.6 33.6 14.6 30 15.1 C23.5 16 17 15.2 13 12.6 Z"
        fill="currentColor"
      />
      <path d="M18 9.2 C19.5 4.5 22 2.2 26 1.6 C25 4 24.6 6.4 24.8 8.6 Z" fill="currentColor" />
      <path d="M22 14.6 L19.6 19 L24.6 15.2 Z" fill="currentColor" />
      <circle cx="16.2" cy="11.2" r="0.9" fill="var(--color-bg, #0b1218)" />
    </svg>
  );
}

export function BookmarkIcon({ filled }: { filled?: boolean }) {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M4.5 2.5h7a.5.5 0 0 1 .5.5v10.4a.3.3 0 0 1-.48.24L8 11.2l-3.52 2.44A.3.3 0 0 1 4 13.4V3a.5.5 0 0 1 .5-.5z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function CheckSmall() {
  return (
    <svg className="ico" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Zero-asset SVG sigils for titles and profile emblems
interface SigilIconProps {
  id: string;
  className?: string;
}

export default function SigilIcon({ id, className }: SigilIconProps) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
  };

  if (id === "arcane-compass") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 5v14M5 12h14M8.5 8.5l7 7M15.5 8.5l-7 7" opacity="0.55" />
        <path d="M12 8l2 4-2 4-2-4z" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (id === "runic-owl") {
    return (
      <svg {...common}>
        <path d="M5 10a7 7 0 0 1 14 0c0 5-3 8-7 9-4-1-7-4-7-9z" />
        <circle cx="9" cy="11" r="1.5" fill="currentColor" stroke="none" />
        <circle cx="15" cy="11" r="1.5" fill="currentColor" stroke="none" />
        <path d="M12 13l-1.5 2h3zM5 6l3 2M19 6l-3 2" />
      </svg>
    );
  }

  if (id === "cyber-circuit") {
    return (
      <svg {...common}>
        <path d="M7 4v5h5v5h5v6M17 4v5h-3M4 9h3M4 15h6v5" />
        <circle cx="7" cy="4" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="17" cy="4" r="1.4" fill="currentColor" stroke="none" />
        <circle cx="17" cy="20" r="1.4" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (id === "dragon-crest") {
    return (
      <svg {...common}>
        <path d="M12 3l7 4v5c0 4-3 7-7 9-4-2-7-5-7-9V7z" />
        <path d="M8 8l4 3 4-3M9 14h6M12 11v5" />
      </svg>
    );
  }

  if (id === "astral-crown") {
    return (
      <svg {...common}>
        <path d="M4 16l2-8 4 4 2-6 2 6 4-4 2 8z" />
        <path d="M5 19h14" />
        <circle cx="12" cy="4" r="1.3" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M12 20V9" />
      <path d="M12 12c-4 0-6-2-6-5 4 0 6 2 6 5zM12 10c4 0 6-2 6-5-4 0-6 2-6 5z" />
      <path d="M8 20h8" />
    </svg>
  );
}

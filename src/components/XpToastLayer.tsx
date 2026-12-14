// Floating XP pill feedback near the top-center XP bar
export interface XpToast {
  id: string;
  amount: number;
}

interface XpToastLayerProps {
  toasts: XpToast[];
}

export default function XpToastLayer({ toasts }: XpToastLayerProps) {
  return (
    <div className="pointer-events-none fixed left-1/2 top-20 z-[100] flex -translate-x-1/2 flex-col items-center gap-1">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className="xp-toast rounded-full border border-rpg-accent/50 bg-rpg-panel/95 px-3 py-1 text-[11px] font-bold text-rpg-accent shadow-[0_0_18px_var(--color-rpg-accent-glow)] backdrop-blur"
        >
          +{toast.amount} XP
        </div>
      ))}
    </div>
  );
}

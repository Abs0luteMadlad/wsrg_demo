import { cn } from "../../lib/utils";

export function OrbGrid({ className }: { className?: string }) {
  return (
    <div
      className={cn("absolute inset-0 z-0", className)}
      style={{
        background: "white",
        backgroundImage: `
          linear-gradient(to right, rgba(14,165,233,0.1) 1px, transparent 1px),
          linear-gradient(to bottom, rgba(14,165,233,0.1) 1px, transparent 1px),
          radial-gradient(circle at 50% 60%, rgba(14,165,233,0.15) 0%, rgba(186,230,253,0.05) 40%, transparent 70%)
        `,
        backgroundSize: "40px 40px, 40px 40px, 100% 100%",
      }}
    />
  );
}

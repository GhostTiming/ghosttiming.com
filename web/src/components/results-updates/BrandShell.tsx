import { Poppins } from "next/font/google";
import type { CSSProperties, ReactNode } from "react";

/**
 * Run 4 a Cause look for the results update pages. The colors, logo and layout
 * match the Run 4 a Cause race portal (getrunvibes.com/hub/run4acause): royal
 * blue header, white logo tile, yellow rule and yellow main button.
 */

const heading = Poppins({ subsets: ["latin"], weight: ["600", "700"], display: "swap" });

export const BRAND_NAME = "Run 4 a Cause";
const BRAND_LOGO =
  "https://d368g9lw5ileu7.cloudfront.net/uploads/generic/genericImage-websiteLogo-252044-1761776254.5181-0.bPaPj-.jpg";

/** The site's color tokens, re-pointed at the Run 4 a Cause palette inside this shell only. */
const brandTokens = {
  "--background": "#f5f6fa",
  "--foreground": "#1b1f2e",
  "--muted": "#565c70",
  "--card": "#ffffff",
  "--border": "#d5d9e6",
  "--accent": "#2b3a9a",
  "--cta": "#f4d312",
  "--cta-text": "#1b1f2e",
  "--danger": "#b42318",
  "--ok-bg": "#e8f6ee",
  "--ok-border": "#2e9a62",
  "--warn-bg": "#fff7da",
  "--warn-border": "#d9a400",
  colorScheme: "light",
} as CSSProperties;

export function BrandShell({
  title,
  subtitle,
  eyebrow,
  narrow,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  eyebrow?: string;
  narrow?: boolean;
  children: ReactNode;
}) {
  const width = narrow ? "max-w-md" : "max-w-xl";
  return (
    <div style={brandTokens} className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="bg-accent text-white">
        <div className={`mx-auto ${width} px-4 py-7 sm:py-9`}>
          <span className="inline-flex h-16 items-center rounded-xl bg-white px-3 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={BRAND_LOGO} alt={BRAND_NAME} className="h-12 w-auto text-sm font-bold text-accent" />
          </span>
          {eyebrow ? <p className="mt-4 text-xs font-semibold uppercase tracking-[0.18em] text-white/80">{eyebrow}</p> : null}
          <h1 className={`${heading.className} ${eyebrow ? "mt-1" : "mt-4"} text-3xl font-bold leading-tight`}>{title}</h1>
          {subtitle ? <div className="mt-1 text-white/90">{subtitle}</div> : null}
          <span className="mt-4 block h-1 w-14 rounded bg-cta" />
        </div>
      </header>
      <main className={`mx-auto w-full ${width} flex-1 px-4 py-6`}>{children}</main>
      <footer className={`mx-auto w-full ${width} px-4 pb-8 text-xs text-muted`}>Race timing by {BRAND_NAME}</footer>
    </div>
  );
}

/** The main button: yellow with dark text, as on the race portal. */
export const primaryButtonClass =
  "min-h-12 w-full rounded-xl border border-black/10 bg-cta px-3 text-lg font-semibold text-cta-text hover:brightness-95 disabled:opacity-60";

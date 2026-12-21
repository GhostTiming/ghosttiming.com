import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        muted: "var(--muted)",
        card: "var(--card)",
        border: "var(--border)",
        accent: "var(--accent)",
        cta: "var(--cta)",
        "cta-text": "var(--cta-text)",
        danger: "var(--danger)",
        "ok-bg": "var(--ok-bg)",
        "ok-border": "var(--ok-border)",
        "warn-bg": "var(--warn-bg)",
        "warn-border": "var(--warn-border)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
export default config;

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: [
    "./index.html",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/renderer/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--wa-app-bg)",
        surface: {
          DEFAULT: "var(--wa-panel)",
          light: "var(--wa-panel-alt)",
          elevated: "var(--wa-rail)",
        },
        brand: {
          DEFAULT: "#25D366",
          teal: "#008069",
          dark: "#075E54",
          light: "#E7FFDB",
        },
        quart: "#1D63FF",
        ink: {
          DEFAULT: "var(--wa-ink)",
          secondary: "var(--wa-ink-muted)",
          muted: "var(--wa-ink-muted)",
        },
      },
      fontFamily: {
        serif: ['"Instrument Serif"', '"Amiri"', "Georgia", "serif"],
        sans: ['"Inter"', '"IBM Plex Sans Arabic"', "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};

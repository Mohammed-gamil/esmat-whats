/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['selector', '[data-theme="dark"]'],
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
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
          light: "#E7FCE3",
        },
        ink: {
          DEFAULT: "var(--wa-ink)",
          secondary: "var(--wa-ink-muted)",
          muted: "var(--wa-ink-muted)",
        },
      },
      fontFamily: {
        sans: ["Segoe UI", "Helvetica Neue", "system-ui", "-apple-system", "BlinkMacSystemFont", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#0b141a",
        foreground: "#e9edef",
        brand: {
          DEFAULT: "#00a884",
          bright: "#25D366",
          light: "#25D366",
          dark: "#008069",
        },
        surface: {
          DEFAULT: "#0b141a",
          card: "#111b21",
          elevated: "#202c33",
          deep: "#0b141a",
          footer: "#091014",
        },
        ink: {
          DEFAULT: "#e9edef",
          dim: "#8696a0",
        },
        rim: "rgba(134, 150, 160, 0.18)",
      },
    },
  },
  plugins: [],
};

import aliasvaultColors from "../../core/models/src/colors/tailwind-preset.cjs";

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./src/**/*.{js,jsx,ts,tsx,html}",
    // Test fixtures are not shipped, so strip out of CSS.
    "!./src/**/__tests__/**"
  ],
  presets: [aliasvaultColors],
  darkMode: 'class',
  theme: {
    extend: {
      keyframes: {
        blink: { '50%': { opacity: '0' } },
      },
      animation: {
        // The text cursor of inputs that draw their own text, such as the account fingerprint boxes.
        blink: 'blink 1s step-end infinite',
      },
    },
  },
  plugins: [],
}
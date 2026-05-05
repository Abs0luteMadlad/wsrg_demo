/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        wsrg: {
          navy: "#0a2e52",
          gray: "#333333",
          light: "#f4f7f9",
          accent: "#0056b3",
          success: "#28a745",
        }
      }
    },
  },
  plugins: [],
}

import type { Config } from 'tailwindcss'

export default {
  darkMode: 'media',
  content: [
    './sidepanel/**/*.{ts,tsx,html}',
    './src/**/*.{ts,tsx,html}',
    './index.html',
  ],
  theme: {
    extend: {
      colors: {
        surface: '#f8fafc',
      },
      fontFamily: {
        sans: ['DM Sans', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Helvetica', 'Arial', 'sans-serif'],
      },
    },
  },
  plugins: [],
} satisfies Config

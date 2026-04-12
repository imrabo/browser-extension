import type { Config } from 'tailwindcss'

export default {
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
    },
  },
  plugins: [],
} satisfies Config

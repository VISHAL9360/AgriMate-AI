/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        heading: ['Playfair Display', 'Georgia', 'serif'],
      },
      colors: {
        forest: {
          950: '#0E2819',
          900: '#153B24',
          800: '#1B4B2E',
          700: '#235E3A',
          600: '#2F7749',
          500: '#3E925B',
        },
        sage: {
          50:  '#F6F9F4',
          100: '#EDF3EA',
          200: '#DCE8D8',
          300: '#BDD3B8',
          400: '#8EAE8B',
          500: '#648566',
          600: '#49684B',
        },
        ivory: {
          50:  '#FDFEFB',
          100: '#F9FAF5',
          200: '#F1F4EC',
          300: '#E5EAE0',
        },
        amber: {
          botanical: '#D4A843',
          warm:      '#C99732',
        },
      },
      boxShadow: {
        'glass':    '0 20px 44px -14px rgba(21, 59, 36, 0.14), 0 4px 12px -2px rgba(21, 59, 36, 0.06)',
        'glass-lg': '0 28px 60px -16px rgba(21, 59, 36, 0.2), 0 8px 20px -4px rgba(21, 59, 36, 0.08)',
        'forest':   '0 18px 40px -10px rgba(21, 59, 36, 0.35)',
        'emerald':  '0 10px 28px -6px rgba(47, 119, 73, 0.32)',
      },
    },
  },
  plugins: [],
}

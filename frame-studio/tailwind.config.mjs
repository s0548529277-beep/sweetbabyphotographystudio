/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: v('bg'),
        surface: v('surface'),
        ink: v('ink'),
        muted: v('muted'),
        line: v('line'),
        brand: v('brand'),
        'brand-ink': v('brand-ink'),
        accent: v('accent'),
        gold: v('gold'),
        good: v('good'),
        warn: v('warn'),
        bad: v('bad'),
      },
      fontFamily: {
        sans: ['var(--font-body)', 'Heebo', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'Rubik', 'Heebo', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgb(60 40 20 / .05), 0 8px 24px -12px rgb(60 40 20 / .18)',
        lift: '0 2px 4px rgb(60 40 20 / .06), 0 18px 40px -16px rgb(60 40 20 / .28)',
      },
      borderRadius: { xl2: '1.25rem' },
      keyframes: {
        pop: { '0%': { transform: 'scale(.92)', opacity: 0 }, '100%': { transform: 'scale(1)', opacity: 1 } },
        rise: { '0%': { transform: 'translateY(8px)', opacity: 0 }, '100%': { transform: 'translateY(0)', opacity: 1 } },
        heart: { '0%': { transform: 'scale(1)' }, '40%': { transform: 'scale(1.35)' }, '100%': { transform: 'scale(1)' } },
      },
      animation: { pop: 'pop .18s ease-out', rise: 'rise .22s ease-out', heart: 'heart .28s ease-out' },
    },
  },
  plugins: [],
};

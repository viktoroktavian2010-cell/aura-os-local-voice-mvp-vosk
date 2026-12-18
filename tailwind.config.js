/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    screens: { xs: '320px', sm: '640px', md: '768px', lg: '1024px', xl: '1280px' },
    extend: {
      colors: {
        obsidian: 'var(--color-bg)',
        gold: 'var(--color-gold)',
        'gold-light': 'var(--color-gold-light)',
        'text-primary': 'var(--color-text)',
        'text-muted': 'var(--color-muted)'
      },
      fontFamily: { display: ['Georgia', 'serif'], sans: ['Inter', 'system-ui', 'sans-serif'] }
    }
  },
  plugins: []
};

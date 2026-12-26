import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Manrope Variable"', 'Manrope', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['"Fraunces Variable"', 'Fraunces', 'Georgia', 'serif'],
      },
      colors: {
        // The official Filesure purple (#A860B9) is `brand-500`. Darker shades
        // are used for text and primary actions to keep AA contrast on white.
        brand: {
          50: '#FAF4FC',
          100: '#F3E6F8',
          200: '#E6CCF0',
          300: '#D3A8E2',
          400: '#BE82D1',
          500: '#A860B9',
          600: '#8E47A2',
          700: '#733685',
          800: '#5C2B6B',
          900: '#4A2456',
          950: '#2C1335',
        },
        ink: {
          DEFAULT: '#211A26',
          soft: '#43384C',
          muted: '#665C70',
          faint: '#756C7F',
        },
        paper: {
          DEFAULT: '#FAF7F3',
          soft: '#F3EEE9',
          deep: '#EBE4DD',
        },
        line: {
          DEFAULT: '#E9E1EC',
          strong: '#D9CDDE',
        },
        // Warm amber surface reserved for the AI suggestion panel so it never
        // reads as a company record card.
        ai: {
          surface: '#FFF8E8',
          'surface-soft': '#FFFCF4',
          'surface-strong': '#FFEDC7',
          border: '#EFD08F',
          ink: '#452A06',
          muted: '#75531F',
          accent: '#A24E08',
        },
        status: {
          active: '#1F6B45',
          'active-bg': '#E7F5EC',
          'active-border': '#B9E0C8',
          amalgamated: '#3E3A8C',
          'amalgamated-bg': '#ECEBFB',
          'amalgamated-border': '#C9C6F0',
          strike: '#544C5C',
          'strike-bg': '#F0EEF2',
          'strike-border': '#DAD5DF',
          liquidation: '#96430B',
          'liquidation-bg': '#FDF0E3',
          'liquidation-border': '#F2D0AC',
        },
      },
      boxShadow: {
        card: '0 1px 2px rgba(33, 26, 38, 0.04), 0 14px 34px -22px rgba(74, 36, 86, 0.28)',
        lift: '0 2px 4px rgba(33, 26, 38, 0.04), 0 26px 50px -24px rgba(74, 36, 86, 0.32)',
        search: '0 1px 2px rgba(33, 26, 38, 0.05), 0 30px 70px -32px rgba(74, 36, 86, 0.4)',
        panel: '0 24px 64px -28px rgba(74, 36, 86, 0.35)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'translateY(12px) scale(0.985)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 0.45s cubic-bezier(0.22, 1, 0.36, 1) both',
        'fade-in': 'fade-in 0.25s ease-out both',
        'scale-in': 'scale-in 0.28s cubic-bezier(0.22, 1, 0.36, 1) both',
      },
    },
  },
  plugins: [],
} satisfies Config;

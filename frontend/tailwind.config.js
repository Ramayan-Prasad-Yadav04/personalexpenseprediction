/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        ivory: {
          DEFAULT: '#F7F3EE',
          light: '#FFFDF9',
          muted: '#EFE8DF',
          border: '#E5DBD0',
        },
        charcoal: {
          DEFAULT: '#1A1A1A',
          soft: '#2E2A27',
          muted: '#5F5952',
          subtle: '#8A8077',
        },
        terracotta: {
          DEFAULT: '#D46743',
          dark: '#B8512F',
          light: '#F4DFD6',
        },
        apricot: {
          DEFAULT: '#E89B5B',
          dark: '#C97C3D',
          light: '#FBEBD9',
        },
        sage: {
          DEFAULT: '#486B59',
          light: '#E3ECE7',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(26, 26, 26, 0.04), 0 6px 20px rgba(26, 26, 26, 0.03)',
        soft: '0 10px 30px rgba(26, 26, 26, 0.06)',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#05080f',
          900: '#070c16',
          850: '#0a1120',
          800: '#0d1626',
          750: '#111c2f',
          700: '#152238',
        },
        panel: {
          DEFAULT: '#0c1524',
          raised: '#101c2e',
          edge: '#1c2b44',
        },
        avia: {
          blue: '#3f8cff',
          cyan: '#38e0f0',
          green: '#2fd48a',
          amber: '#f5a524',
          red: '#f04a55',
          violet: '#8b7cff',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      fontSize: {
        '2xs': ['10px', '14px'],
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(255,255,255,0.03) inset, 0 8px 24px -12px rgba(0,0,0,0.8)',
      },
    },
  },
  plugins: [],
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: { extend: { colors: { ink: '#182d3a', muted: '#637982', brand: '#d64045', 'brand-dark': '#b62d38', mint: '#e8f5f1' }, boxShadow: { soft: '0 16px 50px rgba(35, 62, 74, .08)' } } },
  plugins: [],
}

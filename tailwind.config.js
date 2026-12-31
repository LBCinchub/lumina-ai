// LBC Hub logo palette sampled from lbc-hub-app/public/brand/lbc-hub-logo-v2.png:
// dark blue #1931b7/#1360e7, electric-blue core #0a93fb, purple side nodes
// #712fb5/#550d9f/#350071, deep space #08063d on black.
const lbcBlue = { 50: '#eef4ff', 100: '#dbeafe', 200: '#bcd7ff', 300: '#7db4ff', 400: '#0a93fb', 500: '#1360e7', 600: '#1931b7', 700: '#1d138b', 800: '#08063d', 900: '#05031f', 950: '#020617' };
const lbcPurple = { 50: '#faf5ff', 100: '#f3e8ff', 200: '#e9d5ff', 300: '#d8b4fe', 400: '#b06ee8', 500: '#712fb5', 600: '#550d9f', 700: '#460098', 800: '#350071', 900: '#1e004d', 950: '#12002e' };
const lbcBlueThemed = { ...lbcBlue, 300: 'rgb(var(--lbc-blue-300) / <alpha-value>)', 400: 'rgb(var(--lbc-blue-400) / <alpha-value>)' };
const lbcPurpleThemed = { ...lbcPurple, 300: 'rgb(var(--lbc-purple-300) / <alpha-value>)', 400: 'rgb(var(--lbc-purple-400) / <alpha-value>)' };

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: ["./index.html", "./src/**/*.{ts,tsx,js,jsx}"],
  theme: {
    extend: {
      fontFamily: {
        serif: ['var(--font-serif)'],
        sans: ['var(--font-sans)'],
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)'
      },
      colors: {
        // LBC Hub logo palette: dark blue primary, purple on the side.
        // Legacy decorative pink/fuchsia render logo blue; purple/violet
        // render logo purple; blue/indigo render logo blue. 300/400 are
        // theme-aware (bright on dark, deep logo shades on light) because
        // they are used as text/rings on both themes.
        blue: lbcBlueThemed, indigo: lbcBlue,
        pink: lbcBlueThemed, fuchsia: lbcPurpleThemed,
        purple: lbcPurpleThemed, violet: lbcPurpleThemed,
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))'
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))'
        },
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))'
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))'
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))'
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))'
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))'
        },
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        chart: {
          '1': 'hsl(var(--chart-1))',
          '2': 'hsl(var(--chart-2))',
          '3': 'hsl(var(--chart-3))',
          '4': 'hsl(var(--chart-4))',
          '5': 'hsl(var(--chart-5))'
        },
        sidebar: {
          DEFAULT: 'hsl(var(--sidebar-background))',
          foreground: 'hsl(var(--sidebar-foreground))',
          primary: 'hsl(var(--sidebar-primary))',
          'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
          accent: 'hsl(var(--sidebar-accent))',
          'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
          border: 'hsl(var(--sidebar-border))',
          ring: 'hsl(var(--sidebar-ring))'
        }
      },
      keyframes: {
        'accordion-down': {
          from: { height: '0' },
          to: { height: 'var(--radix-accordion-content-height)' }
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: '0' }
        },
        'fade-up': {
          '0%': { opacity: '0', transform: 'translateY(6px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' }
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '0.4' },
          '50%': { opacity: '1' }
        },
        // LBC AI avatar — pure transform/opacity motion, cheap on mobile.
        'lbc-breathe': {
          '0%, 100%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.03)' }
        },
        'lbc-blink': {
          '0%, 92%, 100%': { transform: 'scaleY(1)' },
          '95%': { transform: 'scaleY(0.08)' },
          '97.5%': { transform: 'scaleY(1)' }
        },
        'lbc-listen': {
          '0%, 100%': { transform: 'scaleY(1)' },
          '50%': { transform: 'scaleY(1.12)' }
        },
        'lbc-glance': {
          '0%, 100%': { transform: 'translateX(0)' },
          '18%, 34%': { transform: 'translateX(-2.4px)' },
          '54%, 72%': { transform: 'translateX(2.4px)' }
        },
        'lbc-tilt': {
          '0%, 100%': { transform: 'rotate(-1.8deg)' },
          '50%': { transform: 'rotate(1.8deg)' }
        },
        'lbc-nod': {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(1.3px)' }
        },
        'lbc-talk': {
          '0%, 100%': { transform: 'scaleY(0.42)' },
          '50%': { transform: 'scaleY(1.16)' }
        },
        'lbc-smile': {
          '0%, 100%': { transform: 'scaleY(1)' },
          '50%': { transform: 'scaleY(1.14)' }
        },
        'lbc-laugh': {
          '0%, 100%': { transform: 'scale(1)' },
          '45%': { transform: 'scale(1.14)' }
        },
        'lbc-glow': {
          '0%, 100%': { opacity: '0.16', transform: 'scale(0.95)' },
          '50%': { opacity: '0.42', transform: 'scale(1.05)' }
        },
        // Photo avatar (user's own) while the assistant is speaking:
        // a gentle scale + lift pulse, livelier than the idle breathe.
        'lbc-speak': {
          '0%, 100%': { transform: 'scale(1) translateY(0)' },
          '50%': { transform: 'scale(1.05) translateY(-2px)' }
        },
        'lbc-nodes': {
          '0%, 100%': { opacity: '0.32' },
          '50%': { opacity: '0.72' }
        }
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
        'fade-up': 'fade-up 0.5s cubic-bezier(0.16, 1, 0.3, 1)',
        'pulse-soft': 'pulse-soft 1.4s ease-in-out infinite',
        'lbc-breathe': 'lbc-breathe 4.8s ease-in-out infinite',
        'lbc-blink': 'lbc-blink 6s ease-in-out infinite',
        'lbc-listen': 'lbc-listen 2.4s ease-in-out infinite',
        'lbc-glance': 'lbc-glance 4.4s ease-in-out infinite',
        'lbc-tilt': 'lbc-tilt 5.6s ease-in-out infinite',
        'lbc-nod': 'lbc-nod 2.6s ease-in-out infinite',
        'lbc-talk': 'lbc-talk 0.34s ease-in-out infinite',
        'lbc-smile': 'lbc-smile 4.8s ease-in-out infinite',
        'lbc-laugh': 'lbc-laugh 0.52s ease-in-out infinite',
        'lbc-glow': 'lbc-glow 2.8s ease-in-out infinite',
        'lbc-speak': 'lbc-speak 0.9s ease-in-out infinite',
        'lbc-nodes': 'lbc-nodes 3.8s ease-in-out infinite'
      }
    }
  },
  plugins: [require("tailwindcss-animate")],
}

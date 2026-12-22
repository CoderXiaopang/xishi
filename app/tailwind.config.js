/** @type {import('tailwindcss').Config} */
const { heroui } = require('@heroui/react');
module.exports = {
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
    '../node_modules/@tremor/**/*.{js,ts,jsx,tsx}',
    '../node_modules/@heroui/theme/dist/**/*.{js,ts,jsx,tsx}', // NextUI theme
  ],
  darkMode: 'class',
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: {
        '2xl': '1400px',
      },
    },
    extend: {
      colors: {
        border: 'var(--border)',
        ignore: 'var(--ignore)',
        desc: 'var(--desc)',
        hover: 'var(--hover)',
        input: 'var(--input)',
        tag: 'var(--tag)',
        ring: 'var(--ring)',
        background: 'var(--background)',
        secondbackground: 'var(--secondbackground)',
        foreground: 'var(--foreground)',
        primary: {
          DEFAULT: 'var(--primary)',
          foreground: 'var(--primary-foreground)',
        },
        secondary: {
          DEFAULT: 'var(--secondary)',
          foreground: 'var(--secondary-foreground)',
        },
        destructive: {
          DEFAULT: 'var(--destructive)',
          foreground: 'var(--destructive-foreground)',
        },
        muted: {
          DEFAULT: 'var(--muted)',
          foreground: 'var(--muted-foreground)',
        },
        accent: {
          DEFAULT: 'var(--accent)',
          foreground: 'var(--accent-foreground)',
        },
        popover: {
          DEFAULT: 'var(--popover)',
          foreground: 'var(--popover-foreground)',
        },
        card: {
          DEFAULT: 'var(--card)',
          foreground: 'var(--card-foreground)',
        },
        header: 'var(--header)',
        // Xishi shell
        rail: 'var(--x-rail)',
        nav: 'var(--x-nav)',
        list: 'var(--x-list)',
        surface: 'var(--x-surface)',
        line: 'var(--x-border)',
        divider2: 'var(--x-divider)',
        hover2: 'var(--x-hover)',
        selected: 'var(--x-selected)',
        muted2: 'var(--x-muted)',
        subtle: 'var(--x-subtle)',
        gold: 'var(--x-accent)',
        'gold-soft': 'var(--x-accent-soft)'
      },
      spacing: {
        '90': '90px',
      },
      borderRadius: {
        lg: `var(--radius)`,
        md: `calc(var(--radius) - 2px)`,
        sm: 'calc(var(--radius) - 4px)',
      },
      // fontFamily: {
      //   sans: ['Inter', 'var(--font-sans)', ...fontFamily.sans],
      // },
      keyframes: {
        'accordion-down': {
          from: { height: 0 },
          to: { height: 'var(--radix-accordion-content-height)' },
        },
        'accordion-up': {
          from: { height: 'var(--radix-accordion-content-height)' },
          to: { height: 0 },
        },
      },
      animation: {
        'accordion-down': 'accordion-down 0.2s ease-out',
        'accordion-up': 'accordion-up 0.2s ease-out',
      },
    },
  },
  safelist: [
    {
      pattern:
        /^(bg-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|background|primary)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
      variants: ['hover', 'ui-selected'],
    },
    {
      pattern: /^(bg-(?:background|primary)\/[0-9]+)$/,
      variants: ['hover'],
    },
    {
      pattern:
        /^(text-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
      variants: ['hover', 'ui-selected'],
    },
    {
      pattern:
        /^(border-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
      variants: ['hover', 'ui-selected'],
    },
    {
      pattern:
        /^(ring-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
    },
    {
      pattern:
        /^(stroke-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
    },
    {
      pattern:
        /^(fill-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|100|200|300|400|500|600|700|800|900|950))$/,
    },
  ],
  plugins: [
    require('tailwindcss-animate'),
    require('@headlessui/tailwindcss'),
    require('@tailwindcss/typography'),
    heroui({
      prefix: 'heroui',
      addCommonColors: false,
      defaultTheme: 'light',
      defaultExtendTheme: 'light',
      layout: {},
      themes: {
        // Xishi: Modern cool-gray minimalist (Linear / Things 3 / Apple Notes)
        light: {
          layout: {},
          colors: {
            background: '#F7F8FA',
            foreground: '#111827',
            divider: '#E5E7EB',
            focus: '#2563EB',
            content1: '#FFFFFF',
            content2: '#F9FAFB',
            content3: '#F3F4F6',
            content4: '#E5E7EB',
            default: { 50: '#F9FAFB', 100: '#F3F4F6', 200: '#E5E7EB', 300: '#D1D5DB', 400: '#9CA3AF', 500: '#6B7280', 600: '#4B5563', 700: '#374151', 800: '#1F2937', 900: '#111827', DEFAULT: '#E5E7EB', foreground: '#111827' },
            primary: { 50: '#EFF6FF', 100: '#DBEAFE', 200: '#BFDBFE', 300: '#93C5FD', 400: '#60A5FA', 500: '#3B82F6', 600: '#2563EB', 700: '#1D4ED8', 800: '#1E40AF', 900: '#1E3A8A', DEFAULT: '#2563EB', foreground: '#FFFFFF' },
          },
        },
        dark: {
          layout: {},
          colors: {
            background: '#0F1115',
            foreground: '#F3F4F6',
            divider: '#252A34',
            focus: '#3B82F6',
            content1: '#161920',
            content2: '#1C2029',
            content3: '#252A34',
            content4: '#2F3542',
            default: { 50: '#111318', 100: '#1C2029', 200: '#252A34', 300: '#374151', 400: '#6B7280', 500: '#9CA3AF', 600: '#D1D5DB', 700: '#E5E7EB', 800: '#F3F4F6', 900: '#F9FAFB', DEFAULT: '#252A34', foreground: '#F3F4F6' },
            primary: { 50: '#172554', 100: '#1E3A8A', 200: '#1E40AF', 300: '#1D4ED8', 400: '#2563EB', 500: '#3B82F6', 600: '#60A5FA', 700: '#93C5FD', 800: '#BFDBFE', 900: '#DBEAFE', DEFAULT: '#3B82F6', foreground: '#FFFFFF' },
          },
        },
      },
    })
  ],
};

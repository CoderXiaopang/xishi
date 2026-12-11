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
        // Xishi: warm paper (light) and warm charcoal (dark), ginkgo-gold accent
        light: {
          layout: {},
          colors: {
            background: '#F5F3EE',
            foreground: '#1C1917',
            divider: '#E7E1D6',
            focus: '#B0731A',
            content1: '#FFFFFF',
            content2: '#FAF8F3',
            content3: '#EFEBE3',
            content4: '#E7E1D6',
            default: { 50: '#FAF8F3', 100: '#F0EBE0', 200: '#E7E1D6', 300: '#D6CFC0', 400: '#A8A29E', 500: '#8A847C', 600: '#6B645B', 700: '#4A443E', 800: '#2D2926', 900: '#1C1917', DEFAULT: '#E7E1D6', foreground: '#1C1917' },
            primary: { 50: '#FBF3E4', 100: '#F5E1BD', 200: '#EBC27D', 300: '#E0A443', 400: '#C98A26', 500: '#B0731A', 600: '#8F5C14', 700: '#6E460F', 800: '#4D310A', 900: '#2C1C06', DEFAULT: '#B0731A', foreground: '#FFFFFF' },
          },
        },
        dark: {
          layout: {},
          colors: {
            background: '#1A1816',
            foreground: '#F5F3EE',
            divider: '#33302C',
            focus: '#E3A63B',
            content1: '#23201D',
            content2: '#2A2724',
            content3: '#33302C',
            content4: '#3A3531',
            default: { 50: '#161412', 100: '#2A2724', 200: '#33302C', 300: '#44403C', 400: '#6B645B', 500: '#8A847C', 600: '#A8A29E', 700: '#C9C3BA', 800: '#E7E5E4', 900: '#F5F3EE', DEFAULT: '#33302C', foreground: '#F5F3EE' },
            primary: { 50: '#2C1C06', 100: '#4D310A', 200: '#6E460F', 300: '#A8701C', 400: '#C98A26', 500: '#E3A63B', 600: '#EBB85E', 700: '#F0C97F', 800: '#F5DDAF', 900: '#FBF0DC', DEFAULT: '#E3A63B', foreground: '#1A1816' },
          },
        },
      },
    })
  ],
};

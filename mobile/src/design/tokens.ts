// UMOYA Design System — Mobile Tokens (Wave 8 revamp)
// Light glass-morphism system, shared with web: page #F4F2FF, ink #1E1B4B,
// family accents (indigo/rose/amber/green/blue). Key names are unchanged so
// every screen updates without behavior changes.

export const C = {
  // ── Backgrounds (deep night palette) ──────────────────────────────────
  bg:       '#F4F2FF',   // page background
  surface:  '#FFFFFF',   // cards, panels
  surface2: '#ECE9FF',   // elevated insets, secondary panels
  card:     '#FFFFFF',   // card background
  // ── Borders ────────────────────────────────────────────────────────────
  border:      '#E3E0FF',
  borderLight: '#FFFFFF',
  // ── UMOYA Brand Colors ──────────────────────────────────────────────────
  teal:   '#4338CA',   // Primary Indigo — primary brand, AI, active states
  green:  '#065F46',   // Deep Green — success, stable, growth
  blue:   '#1E40AF',   // Deep Blue — info, links, secondary actions
  violet: '#3730A3',   // Indigo — nursing workflows accent
  coral:  '#9D174D',   // Deep Rose — critical alerts, urgent CTAs
  amber:  '#92400E',   // Deep Amber — warnings, high severity
  orange: '#92400E',   // Deep Amber — escalation
  red:    '#9D174D',   // Deep Rose — danger, blood bank, critical
  // ── Semantic aliases (keep for backward compat) ────────────────────────
  purple: '#3730A3',
  // ── Text ────────────────────────────────────────────────────────────────
  text:          '#1E1B4B',   // primary body text
  textPrimary:   '#1E1B4B',
  textSecondary: '#3F3F46',
  textMuted:     '#6B7280',
} as const;

export const FONT = {
  ui:   'PlusJakartaSans_400Regular',
  uiMd: 'PlusJakartaSans_500Medium',
  uiSb: 'PlusJakartaSans_600SemiBold',
  uiBd: 'PlusJakartaSans_700Bold',
  uiXb: 'PlusJakartaSans_800ExtraBold',
  uiBk: 'PlusJakartaSans_800ExtraBold',
  mono:   'JetBrainsMono_400Regular',
  monoBd: 'JetBrainsMono_700Bold',
} as const;

export const RADIUS = {
  xs:   6,
  sm:   8,
  md:   12,
  lg:   16,
  xl:   20,
  xxl:  24,
  card: 14,
  pill: 99,
} as const;

export const SHADOW = {
  sm: {
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.30,
    shadowRadius: 14,
    elevation: 8,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.40,
    shadowRadius: 22,
    elevation: 14,
  },
  heavy: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.50,
    shadowRadius: 30,
    elevation: 20,
  },
  teal: {
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
} as const;

// Semantic severity — unchanged names, updated to the family-accent palette
export const SEVERITY = {
  critical: '#9D174D',
  high:     '#9D174D',
  warning:  '#92400E',
  medium:   '#1E40AF',
  stable:   '#065F46',
  info:     '#1E40AF',
  normal:   '#065F46',
  low:      '#92400E',
  elevated: '#92400E',
} as const;

// UMOYA gradient pairs (for LinearGradient usage)
export const GRADIENTS = {
  brand:    ['#312E81', '#4338CA'],   // indigo → indigo
  night:    ['#F4F2FF', '#FFFFFF'],   // page bg
  coral:    ['#9D174D', '#831843'],   // alert
  info:     ['#3730A3', '#1E40AF'],
  surface:  ['#FFFFFF', '#ECE9FF'],
} as const;

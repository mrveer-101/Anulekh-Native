/**
 * core/subjectIcon — picks an icon and colour for an exam/assignment from its subject (and exam type).
 *
 * Rules are checked top to bottom; the first whose pattern matches wins, otherwise a book icon.
 * Icons are MaterialCommunityIcons names (bundled with @expo/vector-icons — nothing to download).
 * To support a new subject, add one line to RULES.
 */
import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

export type SubjectIconName = ComponentProps<typeof MaterialCommunityIcons>['name'];
export interface SubjectIcon { icon: SubjectIconName; color: string; bg: string }

const RULES: [RegExp, SubjectIconName, string, string][] = [
  // pattern                                                                       icon                    colour     background
  [/math|algebra|calculus|geometry|trigonometr|statistic|quant|aptitude/i,         'calculator-variant',   '#2563EB', '#DBEAFE'],
  [/physic|mechanic|jee|engineer|electr/i,                                          'atom',                 '#7C3AED', '#EDE9FE'],
  [/chemi/i,                                                                         'flask-outline',        '#0D9488', '#CCFBF1'],
  [/bio|botany|zoology|neet|medic|nursing|anatomy|pharma/i,                          'dna',                  '#16A34A', '#DCFCE7'],
  [/computer|programming|coding|\bit\b|software|data|python|java/i,                  'laptop',               '#0891B2', '#CFFAFE'],
  [/politic|constitution|civics|polity|law|legal|upsc|gpsc|\bias\b/i,                    'scale-balance',        '#B45309', '#FEF3C7'],
  [/econom|finance|commerce|account|business|bank|cmat|\bcat\b|mba|management/i,     'chart-line',           '#EA580C', '#FFEDD5'],
  [/history|archaeolog/i,                                                            'pillar',               '#A16207', '#FEF9C3'],
  [/geograph|environment|earth|ecology/i,                                            'earth',                '#0284C7', '#E0F2FE'],
  [/sociolog|social|anthropolog/i,                                                   'account-group',        '#DB2777', '#FCE7F3'],
  [/psycholog|philosoph/i,                                                           'brain',                '#9333EA', '#F3E8FF'],
  [/english|hindi|gujarati|sanskrit|language|literature|grammar|french|german/i,    'translate',            '#4F46E5', '#E0E7FF'],
  [/\barts?\b|drawing|design|music|dance/i,                                         'palette',              '#E11D48', '#FFE4E6'],
  [/ssc|railway|government|police|defen[cs]e|army/i,                                 'shield-star-outline',  '#475569', '#E2E8F0'],
];

const FALLBACK: SubjectIcon = { icon: 'book-open-page-variant', color: '#2563EB', bg: '#DBEAFE' };

/** Icon + colours for a request, matched on its subject first, then its exam type. */
export function subjectIcon(subject?: string | null, examType?: string | null): SubjectIcon {
  for (const text of [subject, examType]) {
    if (!text) continue;
    const rule = RULES.find(([pattern]) => pattern.test(text));
    if (rule) return { icon: rule[1], color: rule[2], bg: rule[3] };
  }
  return FALLBACK;
}

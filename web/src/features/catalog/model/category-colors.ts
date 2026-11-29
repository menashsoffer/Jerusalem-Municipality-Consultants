/** Dot colours for the category buttons, by the category's rank (the data has no colour). */
export const CATEGORY_COLORS = [
  '#e6007e',
  '#f59c0e',
  '#6093cd',
  '#8a9a00',
  '#2d2b55',
  '#c9662f',
  '#4e8a63',
  '#9a7414',
  '#6b8a7a',
  '#9b1c2c',
  '#7a5fb0',
  '#3e5c4d',
];

export function categoryColor(rank: number): string {
  return CATEGORY_COLORS[rank % CATEGORY_COLORS.length] ?? '#2d2b55';
}

export const DEVICES = ['phone', 'desktop'] as const;
export type Device = (typeof DEVICES)[number];

export const mockupPath = (screenId: string): string =>
  `documentation/design/mockups/${screenId}.html`;

export const baselinePath = (screenId: string, device: Device): string =>
  `e2e/screens/baseline/screens-${device}/${screenId}.aria.yml`;

/** One error message per file the command needs and cannot find. */
export function missingFiles(screenId: string, exists: (path: string) => boolean): string[] {
  const paths = [mockupPath(screenId), ...DEVICES.map((d) => baselinePath(screenId, d))];
  return paths.filter((p) => !exists(p)).map((p) => `Missing file: ${p}`);
}

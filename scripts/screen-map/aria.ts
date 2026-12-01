// Reads the approved accessibility trees of the screen checks (e2e/screens/baseline/*/*.aria.yml)
// into the controls an agent or a test can act on (screen-map spec, 2.2).

const ROLES = [
  'heading',
  'button',
  'link',
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'checkbox',
  'radio',
  'switch',
  'tab',
  'menuitem',
  'spinbutton',
  'slider',
] as const;

export type ControlRole = (typeof ROLES)[number];

/** One thing on the screen, as getByRole finds it. */
export interface Control {
  role: ControlRole;
  name: string;
  level?: number;
  /** A link's target, as in its href. */
  url?: string;
}

/** Each device's controls; a screen the checks open on one device only lacks the other. */
export type Runtime = Partial<Record<'phone' | 'desktop', Control[]>>;

const LINE = new RegExp(
  `^\\s*- '?(${ROLES.join('|')})(?=[ :']|$)(?: "((?:[^"\\\\]|\\\\.)*)")?(?: \\[level=(\\d)\\])?`,
);
const URL_LINE = /^\s*- \/url: (["']?)(.*)\1$/;

function controlAt(line: string): Control | undefined {
  const m = LINE.exec(line);
  if (!m) return undefined;
  const control: Control = { role: m[1] as ControlRole, name: (m[2] ?? '').replace(/\\"/g, '"') };
  if (m[3]) control.level = Number(m[3]);
  return control;
}

/** The headings, buttons, links and fields of one accessibility tree, in screen order. */
export function controls(yaml: string): Control[] {
  const found: Control[] = [];
  for (const line of yaml.split('\n')) {
    const url = URL_LINE.exec(line)?.[2];
    const last = found.at(-1);
    if (url !== undefined && last?.role === 'link' && last.url === undefined) last.url = url;
    const control = controlAt(line);
    if (control) found.push(control);
  }
  return found;
}

/** A baseline file: the device folder, and the picture's name (a screen id or a state). */
export interface TreeFile {
  path: string;
  text: string;
}

const TREE_PATH = /screens-(phone|desktop)\/([^/]+)\.aria\.yml$/;

/** Each tree's controls, by its name and then by device. */
export function runtimeLayer(files: readonly TreeFile[]): Map<string, Runtime> {
  const layer = new Map<string, Runtime>();
  for (const file of files) {
    const m = TREE_PATH.exec(file.path);
    const [device, name] = [m?.[1] as 'phone' | 'desktop' | undefined, m?.[2]];
    if (!device || !name) continue;
    layer.set(name, { ...layer.get(name), [device]: controls(file.text) });
  }
  return layer;
}

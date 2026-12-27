// Draws one of our own illustrations (scenes/*.svg) inside the page, so the page's stylesheet can
// move its parts and stop them for a visitor who asked for less motion. The files are part of
// this repository, never data, and all share one skyline.
import { useLayoutEffect, useRef } from 'react';
import styles from './scene.module.css';

const FILES: Record<string, string> = import.meta.glob('./scenes/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const FALLBACK = 'form';

function parse(name: string): SVGSVGElement | null {
  const text = FILES[`./scenes/${name}.svg`];
  if (!text) return null;
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  return document.importNode(root, true) as unknown as SVGSVGElement;
}

function draw(name: string): SVGSVGElement | null {
  const svg = parse(name) ?? parse(FALLBACK);
  const skyline = parse('skyline');
  svg?.querySelector('[data-skyline]')?.replaceWith(...(skyline?.childNodes ?? []));
  svg?.setAttribute('focusable', 'false');
  return svg;
}

interface Props {
  name: string;
  className?: string | undefined;
  /** Only the large picture of a screen moves; the small ones on the cards stand still. */
  moving?: boolean;
}

export function Scene({ name, className = '', moving = false }: Props) {
  const frame = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const svg = draw(name);
    if (svg) frame.current?.replaceChildren(svg);
  }, [name]);
  const motion = moving ? (styles.moving ?? '') : '';
  return (
    <span
      ref={frame}
      className={`${styles.scene ?? ''} ${motion} ${className}`}
      data-scene={name}
      aria-hidden="true"
    />
  );
}

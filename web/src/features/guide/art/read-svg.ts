// Turns one of our own scene files into elements. The site's security policy allows no string to
// be parsed as markup (require-trusted-types-for in csp.ts), DOMParser included, so the elements
// are built one by one. It reads only what the scene files use: tags, "quoted" attributes, text.
const SVG = 'http://www.w3.org/2000/svg';
const TOKEN = /<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g;
const ATTRIBUTE = /([\w-]+)="([^"]*)"/g;

function element(tag: string, attributes: string): SVGElement {
  const made = document.createElementNS(SVG, tag);
  for (const [, name = '', value = ''] of attributes.matchAll(ATTRIBUTE)) {
    if (name !== 'xmlns') made.setAttribute(name, value);
  }
  return made;
}

/** The root <svg> of the file, or null when the text holds none. */
export function readSvg(text: string): SVGElement | null {
  const top = document.createDocumentFragment();
  let parent: ParentNode & Node = top;
  for (const [, closing, tag, attributes = '', empty, words] of text.matchAll(TOKEN)) {
    if (words) parent.append(words);
    else if (closing) parent = parent.parentElement ?? top;
    else if (tag) {
      const made = element(tag, attributes);
      parent.append(made);
      if (!empty) parent = made;
    }
  }
  return top.querySelector('svg');
}

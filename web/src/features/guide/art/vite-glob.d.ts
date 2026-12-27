// The one form of Vite's import.meta.glob this site uses: text files, read at build time.
interface ImportMeta {
  glob(
    pattern: string,
    options: { query: '?raw'; import: 'default'; eager: true },
  ): Record<string, string>;
}

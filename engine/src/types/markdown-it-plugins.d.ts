// The markdown-it organisation plugins ship no TypeScript declarations.
declare module 'markdown-it-footnote' { import type { PluginSimple } from 'markdown-it'; const p: PluginSimple; export default p; }
declare module 'markdown-it-mark' { import type { PluginSimple } from 'markdown-it'; const p: PluginSimple; export default p; }
declare module 'markdown-it-sub' { import type { PluginSimple } from 'markdown-it'; const p: PluginSimple; export default p; }
declare module 'markdown-it-sup' { import type { PluginSimple } from 'markdown-it'; const p: PluginSimple; export default p; }
declare module 'markdown-it-deflist' { import type { PluginSimple } from 'markdown-it'; const p: PluginSimple; export default p; }
declare module 'markdown-it-emoji' {
  import type { PluginWithOptions } from 'markdown-it';
  type EmojiOptions = { shortcuts?: Record<string, string | string[]>; defs?: Record<string, string>; enabled?: string[] };
  export const full: PluginWithOptions<EmojiOptions>;
  export const light: PluginWithOptions<EmojiOptions>;
  export const bare: PluginWithOptions<EmojiOptions>;
}

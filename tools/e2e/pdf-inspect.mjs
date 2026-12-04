// node pdf-inspect.mjs <file.pdf> -> {"bytes":n,"pages":n,"images":n,"fonts":[...],"colors":n}
// Just enough PDF reading for the export check: object dictionaries + inflated streams, no parser.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const buf = readFileSync(process.argv[2]);
const raw = buf.toString('latin1');
// Inflate every Flate stream (content streams, object streams) into a separate searchable string.
const inflated = [];
const re = /stream\r?\n/g;
for (let m; (m = re.exec(raw)); ) {
  const end = raw.indexOf('endstream', m.index);
  if (end < 0) break;
  try { inflated.push(inflateSync(buf.subarray(m.index + m[0].length, end)).toString('latin1')); } catch { /* not Flate */ }
  re.lastIndex = end + 9;
}
const text = raw + '\n' + inflated.join('\n');

const fonts = [...new Set([...text.matchAll(/\/BaseFont\s*\/(?:[A-Z]{6}\+)?([\w-]+)/g)].map((m) => m[1]))];
const colors = new Set([...text.matchAll(/([\d.]+ [\d.]+ [\d.]+) (?:rg|RG)\b/g)].map((m) => m[1]));
console.log(JSON.stringify({
  bytes: buf.length,
  pages: (raw.match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length,
  images: (text.match(/\/Subtype\s*\/Image\b/g) ?? []).length,
  fonts,
  colors: colors.size,
}));

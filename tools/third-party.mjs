// THIRD-PARTY-NOTICES.txt: every component SuzuriMD ships and its licence text. Run after a dependency changes:
//   node tools/third-party.mjs
// The page's npm packages (production tree) are read from engine/node_modules; the host's NuGet packages from the
// NuGet cache; the fonts from the repo. publish.ps1 copies the result beside SuzuriMD.exe.
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const engine = join(root, 'engine');
const nuget = process.env.NUGET_PACKAGES ?? join(homedir(), '.nuget', 'packages');

function licenceText(dir) {
  const f = existsSync(dir) && readdirSync(dir).find((n) => /^(licen[cs]e|copying)(\.|-|$)/i.test(n));
  return f ? readFileSync(join(dir, f), 'utf8').trim() : null;
}

const tree = JSON.parse(execSync('npm ls --omit=dev --all --json --long', { cwd: engine, maxBuffer: 64 << 20 }).toString());
const seen = new Map();
(function walk(deps) {
  for (const [name, d] of Object.entries(deps ?? {})) {
    const key = `${name}@${d.version}`;
    if (!d.version || seen.has(key)) continue;
    const dir = d.path ?? join(engine, 'node_modules', name); // nested copies live under their parent
    const pkg = existsSync(join(dir, 'package.json')) ? JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) : {};
    seen.set(key, { name, version: d.version, licence: pkg.license ?? '(see text)', text: licenceText(dir) });
    walk(d.dependencies);
  }
})(tree.dependencies);

const nugetFile = (...p) => { const f = join(nuget, ...p); return existsSync(f) ? readFileSync(f, 'utf8').trim() : null; };
const host = [
  { name: 'LibGit2Sharp 0.32.0', licence: 'MIT', text: nugetFile('libgit2sharp', '0.32.0', 'App_Readme', 'LICENSE.md') },
  { name: 'libgit2 (LibGit2Sharp.NativeBinaries 2.0.324)', licence: 'GPL-2.0 with linking exception', text: nugetFile('libgit2sharp.nativebinaries', '2.0.324', 'libgit2', 'libgit2.license.txt') },
  { name: '.NET runtime and libraries', licence: 'MIT', text: 'Copyright (c) .NET Foundation and Contributors. Licensed under the MIT License: https://github.com/dotnet/runtime/blob/main/LICENSE.TXT' },
  { name: '.NET MAUI', licence: 'MIT', text: 'Copyright (c) .NET Foundation and Contributors. Licensed under the MIT License: https://github.com/dotnet/maui/blob/main/LICENSE.txt' },
  { name: 'Windows App SDK', licence: 'Microsoft Software License Terms', text: 'Redistributed under the Microsoft Software License Terms for the Windows App SDK: https://www.nuget.org/packages/Microsoft.WindowsAppSDK/License' },
  { name: 'Source Serif 4 (font)', licence: 'OFL-1.1', text: readFileSync(join(engine, 'src', 'assets', 'fonts', 'SourceSerif4-OFL.md'), 'utf8').trim() },
  { name: 'Open Sans (font)', licence: 'OFL-1.1', text: 'Copyright 2020 The Open Sans Project Authors (https://github.com/googlefonts/opensans). Licensed under the SIL Open Font License, Version 1.1: https://openfontlicense.org' },
];

const rule = '\n\n' + '-'.repeat(78) + '\n\n';
const entries = [
  ...host,
  ...[...seen.values()].sort((a, b) => a.name.localeCompare(b.name)).map((p) => ({ name: `${p.name} ${p.version}`, licence: p.licence, text: p.text })),
];
const missing = entries.filter((e) => !e.text).map((e) => e.name);
const out = 'SuzuriMD includes the following third-party components. Each is licensed to you under its own terms, below;\n' +
  'SuzuriMD\'s own licence (LICENSE) does not change them.' + rule +
  entries.map((e) => `${e.name}\nLicence: ${e.licence}\n\n${e.text ?? '(no licence file in the package; see its licence identifier above)'}`).join(rule) + '\n';
writeFileSync(join(root, 'THIRD-PARTY-NOTICES.txt'), out);
console.log(`${entries.length} components${missing.length ? `; no licence text: ${missing.join(', ')}` : ''}`);

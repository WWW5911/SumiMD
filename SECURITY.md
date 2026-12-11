# Security

## Reporting a vulnerability

Please do **not** open a public issue for a security problem. Report it privately through GitHub:
**Security > Report a vulnerability** on this repository (a private advisory only the maintainer sees).

Include the SuzuriMD version (⋯ > About), what you did, what happened, and a sample file if one triggers it. You will
get an answer within 7 days. Please give a reasonable time for a fix before disclosing it publicly.

## Supported versions

Only the latest release (including the latest beta) receives security fixes.

## What SuzuriMD protects

SuzuriMD opens untrusted Markdown. It is designed so that a document cannot:

- run script (a strict Content Security Policy; HTML in Markdown is sanitised),
- reach the network (no remote images, fonts or requests; links open in your browser only when you click them),
- read files outside its folder (local images are served only from the document's folder, or folders you allowed),
- write anything (SuzuriMD writes a Markdown file only when you edit and save it).

A way around any of these is a vulnerability. So is a crash or hang from a crafted file, though those can also be
reported as ordinary bugs.

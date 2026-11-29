# @zkpass/html-xpath

[![npm](https://img.shields.io/npm/v/@zkpass/html-xpath)](https://www.npmjs.com/package/@zkpass/html-xpath)
[![CI](https://github.com/zkPassOfficial/zkPass-HTML-XPath/actions/workflows/ci.yml/badge.svg)](https://github.com/zkPassOfficial/zkPass-HTML-XPath/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/@zkpass/html-xpath)](LICENSE)

Source offsets of the element an XPath selects in an HTML document.

The document is parsed with [parse5](https://github.com/inikulin/parse5) and the XPath 1.0
expression is evaluated with [xpath](https://github.com/goto100/xpath), so the result does not
depend on the host's DOM. Node, browsers and Cloudflare Workers return the same offsets for the same
input. zkPass uses this to let a prover and a verifier agree on which bytes of a page a proof refers
to.

## Install

```sh
npm install @zkpass/html-xpath
```

ESM only. Node 18 or later, browsers and Cloudflare Workers; the package and its dependencies are
plain JavaScript.

## Usage

```js
import { locateHtmlXPath } from "@zkpass/html-xpath";

const html = '<html><body><span id="price">250.50</span></body></html>';
const { startTag, endTag } = locateHtmlXPath(html, "//span[@id='price']");

html.slice(startTag.startOffset, startTag.endOffset); // '<span id="price">'
html.slice(startTag.endOffset, endTag.startOffset); // '250.50'
html.slice(endTag.startOffset, endTag.endOffset); // '</span>'
```

Offsets are indices into the string passed in. For byte offsets into a UTF-8 document, pass it as a
string with one character per byte, e.g. `String.fromCharCode(...bytes)`.

## API

### `locateHtmlXPath(html: string, xpath: string): HtmlXPathLocation`

Returns `{ startTag: { startOffset, endOffset }, endTag: { startOffset, endOffset } }` for the first
element the XPath selects in document order. Ranges are `[startOffset, endOffset)`.

Throws `HtmlXPathError` if the expression is not XPath 1.0, selects no element (nothing, or a value
such as `count(//p)`), or selects an element with no end tag in the source (`<br>`, a `<td>` closed
by the next row).

### `isXPath(text: string): boolean`

Whether `text` parses as an XPath 1.0 expression.

### `htmlTextRuns(html: string): TextRun[]`

The text between the document's tags, comments and doctype, in order, as `{ text, at }`.

### `maskHtmlText(html: string, mask: string): string`

The document with each text run replaced by `mask` repeated to the same length. Tags, comments and
the doctype stay where they are, so `locateHtmlXPath` returns the same offsets on the masked
document. Whitespace-only text is left alone: a parser decides the tree by it (before `<html>`, in
`<head>`, in a table).

### `class HtmlXPathError extends Error`

`xpath` is the expression; `reason` is `"is not an XPath"`, `"selects no element"` or
`"selects an element without an end tag"`; the message is `${xpath} ${reason}`.

### Types

`TagLocation`, `HtmlXPathLocation`, `TextRun`, `HtmlXPathFailure`.

## Parsing details

- parse5 with `scriptingEnabled: false`, as in jsdom. `<noscript>` content is parsed as markup.
- The tree is copied into an [@xmldom/xmldom](https://github.com/xmldom/xmldom) document for xpath.
  `<template>` content is not copied. Attributes whose names are not XML names (`@click`, `:bound`)
  are dropped, since xmldom cannot represent them.
- Tags, comments and the doctype are taken from the tokenizer, so markup the tree builder discards
  (a second `<html>` tag, a stray end tag) still counts as markup in `htmlTextRuns` and
  `maskHtmlText`.
- The last parsed document is cached, so consecutive calls on the same string parse once.

## Versioning

parse5, xpath and @xmldom/xmldom determine the offsets, so they are pinned to exact versions.
Semantic versioning covers the offsets as well as the API:

- Major: incompatible API change.
- Minor: additions, or a bump of a pinned dependency that can change an offset.
- Patch: fixes that change no offset.

[CHANGELOG.md](CHANGELOG.md) lists the pinned versions of each release.

## Development

```sh
npm install
npm run check   # prettier, eslint, tsc, vitest with coverage
npm run build   # dist/
```

Tests compare each result with jsdom's node locations for the same document and XPath. Changes come
with a test and, if visible to users, a line under _Unreleased_ in CHANGELOG.md. Bumping parse5,
xpath or @xmldom/xmldom gets its own changelog line and at least a minor version.

## Publishing

```sh
npm version <major|minor|patch>   # bumps package.json, commits, tags vX.Y.Z
git push --follow-tags
npm publish                       # prepublishOnly runs check and build
```

Move the _Unreleased_ entries of CHANGELOG.md under the new version first.

## Security

See [SECURITY.md](SECURITY.md).

## License

Apache-2.0, © 2026 zkPass. See [LICENSE](LICENSE) and [NOTICE](NOTICE).

import { Parser } from "parse5";
import type { DefaultTreeAdapterMap, DefaultTreeAdapterTypes as Tree, Token } from "parse5";
import { DOMImplementation } from "@xmldom/xmldom";
import type { Document, Node } from "@xmldom/xmldom";
import { parse as parseXPath, select1 } from "xpath";

// Parse with parse5 (scripting off, as in jsdom) keeping source locations, then copy the tree into a DOM the
// `xpath` package can evaluate against. Markup locations are recorded from the tokenizer, not the tree: the tree
// builder drops a duplicate <html> tag or a stray end tag, but masking must keep them. Offsets are indices into
// the input string.

/** A tag's range in the source, `[startOffset, endOffset)`. */
export interface TagLocation {
  startOffset: number;
  endOffset: number;
}

/** Start and end tag of the element an XPath selects. */
export interface HtmlXPathLocation {
  startTag: TagLocation;
  endTag: TagLocation;
}

/** Text between two pieces of markup, and its offset. */
export interface TextRun {
  text: string;
  at: number;
}

/** Why `locateHtmlXPath` failed. */
export type HtmlXPathFailure =
  "is not an XPath" | "selects no element" | "selects an element without an end tag";

/** Thrown by `locateHtmlXPath`. The message is `${xpath} ${reason}`. */
export class HtmlXPathError extends Error {
  readonly xpath: string;
  readonly reason: HtmlXPathFailure;
  constructor(xpath: string, reason: HtmlXPathFailure) {
    super(`${xpath} ${reason}`);
    this.name = "HtmlXPathError";
    this.xpath = xpath;
    this.reason = reason;
  }
}

interface ParsedHtml {
  html: string;
  document: Document;
  /** source location of each DOM element */
  elementLocations: WeakMap<object, Token.ElementLocation>;
  /** tags, comments and doctype, in source order */
  markupLocations: Token.Location[];
}

class RecordingParser extends Parser<DefaultTreeAdapterMap> {
  readonly markupLocations = new Set<Token.Location>();
  private record(token: { location: Token.Location | null }) {
    if (token.location) this.markupLocations.add(token.location);
  }
  override onStartTag(token: Token.TagToken) {
    this.record(token);
    super.onStartTag(token);
  }
  override onEndTag(token: Token.TagToken) {
    this.record(token);
    super.onEndTag(token);
  }
  override onComment(token: Token.CommentToken) {
    this.record(token);
    super.onComment(token);
  }
  override onDoctype(token: Token.DoctypeToken) {
    this.record(token);
    super.onDoctype(token);
  }
}

// Omit attributes such as `@click` whose names the XML DOM cannot represent.
const XML_NAME = /^[A-Za-z_][\w.-]*(?::[A-Za-z_][\w.-]*)?$/;

// Cache the last document for consecutive queries against the same HTML.
let cached: ParsedHtml | undefined;

function parseHtml(html: string): ParsedHtml {
  if (cached?.html === html) return cached;
  const parser = new RecordingParser({ sourceCodeLocationInfo: true, scriptingEnabled: false });
  parser.tokenizer.write(html, true);
  const document = new DOMImplementation().createDocument(null, "", null);
  const elementLocations = new WeakMap<object, Token.ElementLocation>();
  copyChildren(parser.document, document, document, elementLocations);
  const markupLocations = [...parser.markupLocations].sort((a, b) => a.startOffset - b.startOffset);
  cached = { html, document, elementLocations, markupLocations };
  return cached;
}

// <template> content is not in childNodes and so is not copied, as in a browser.
function copyChildren(
  source: Tree.ParentNode,
  target: Node,
  document: Document,
  locations: ParsedHtml["elementLocations"],
) {
  for (const child of source.childNodes) {
    if ("tagName" in child) {
      const element = document.createElement(child.tagName);
      for (const { name, value } of child.attrs) {
        if (XML_NAME.test(name)) element.setAttribute(name, value);
      }
      if (child.sourceCodeLocation) locations.set(element, child.sourceCodeLocation);
      copyChildren(child, element, document, locations);
      target.appendChild(element);
    } else if (child.nodeName === "#text") {
      target.appendChild(document.createTextNode(child.value));
    } else if (child.nodeName === "#comment") {
      target.appendChild(document.createComment(child.data));
    }
  }
}

/** Whether a text is an XPath 1.0 expression. */
export function isXPath(text: string): boolean {
  try {
    parseXPath(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Start and end tag offsets of the first element `xpath` selects. Throws `HtmlXPathError` if `xpath` is not XPath
 * 1.0, selects no element (nothing, or a value such as `count(//p)`), or selects an element with no end tag.
 */
export function locateHtmlXPath(html: string, xpath: string): HtmlXPathLocation {
  if (!isXPath(xpath)) throw new HtmlXPathError(xpath, "is not an XPath");
  const { document, elementLocations } = parseHtml(html);
  // xmldom has its own DOM types; xpath is typed against the global DOM. The objects are compatible.
  const node = select1(xpath, document as unknown as globalThis.Node);
  if (!node || typeof node !== "object" || node.nodeType !== 1)
    throw new HtmlXPathError(xpath, "selects no element");
  const location = elementLocations.get(node);
  if (!location?.startTag || !location.endTag)
    throw new HtmlXPathError(xpath, "selects an element without an end tag");
  const { startTag, endTag } = location;
  return {
    startTag: { startOffset: startTag.startOffset, endOffset: startTag.endOffset },
    endTag: { startOffset: endTag.startOffset, endOffset: endTag.endOffset },
  };
}

/** Text between the document's tags, comments and doctype, in order. */
export function htmlTextRuns(html: string): TextRun[] {
  const runs: TextRun[] = [];
  let at = 0;
  for (const { startOffset, endOffset } of parseHtml(html).markupLocations) {
    if (startOffset > at) runs.push({ text: html.slice(at, startOffset), at });
    at = endOffset;
  }
  if (at < html.length) runs.push({ text: html.slice(at), at });
  return runs;
}

/**
 * The document with each text run replaced by `mask`; same length, markup unchanged. Whitespace-only text is kept
 * because it decides the tree a parser builds (before <html>, in <head>, in a table).
 */
export function maskHtmlText(html: string, mask: string): string {
  let masked = html;
  for (const { text, at } of htmlTextRuns(html)) {
    if (/^\s*$/.test(text)) continue;
    masked = masked.slice(0, at) + mask.repeat(text.length) + masked.slice(at + text.length);
  }
  return masked;
}

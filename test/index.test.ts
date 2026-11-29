import { describe, expect, test } from "vitest";
import { JSDOM } from "jsdom";
import {
  HtmlXPathError,
  type HtmlXPathLocation,
  htmlTextRuns,
  isXPath,
  locateHtmlXPath,
  maskHtmlText,
} from "../src/index.js";

// Tag-scanning edge cases: CRLF, `>` in an attribute value, a multi-line comment, markup inside a script, a
// duplicate <html> tag, a stray end tag, a noscript, a void element.
const PAGE =
  '<!doctype html>\r\n<html><html lang="en">\r\n<head><title>t</title></head>\r\n<body>\r\n</div>' +
  '<p id="a">x\r\ny</p>\r\n<span id="b" title="1>2" @click="go" :bound="v">z</span>\r\n' +
  '<!-- over\r\ntwo lines, with <b>markup</b> -->\r\n<script id="s">{"k":"<b>v</b>"}</script>\r\n' +
  '<noscript><div id="n">n</div></noscript>\r\n<table>\r\n<tr><td>USD</td><td>250</td></tr>\r\n</table>\r\n' +
  "<br>\r\n</body></html>\r\n";

const innerSourceOf = (html: string, xpath: string) => {
  const { startTag, endTag } = locateHtmlXPath(html, xpath);
  return html.slice(startTag.endOffset, endTag.startOffset);
};

// Reference locations from jsdom.
const locateWithJsdom = (html: string, xpath: string) => {
  const dom = new JSDOM(html, { includeNodeLocations: true });
  const { document, XPathResult } = dom.window;
  const node = document.evaluate(xpath, document, null, XPathResult.ANY_TYPE, null).iterateNext();
  if (!node) throw new Error(`${xpath} selects nothing in jsdom`);
  // @types/jsdom types the location through parse5 types the project service cannot resolve
  const location = dom.nodeLocation(node) as unknown as Partial<HtmlXPathLocation> | null;
  if (!location?.startTag || !location.endTag) throw new Error(`${xpath} has no tags in jsdom`);
  const { startTag, endTag } = location;
  return {
    startTag: { startOffset: startTag.startOffset, endOffset: startTag.endOffset },
    endTag: { startOffset: endTag.startOffset, endOffset: endTag.endOffset },
  };
};

describe("isXPath", () => {
  test("tells an XPath from any other text", () => {
    expect(isXPath("//span[@id='uid']")).toBe(true);
    expect(isXPath("//tr[td[1]='USD']/td[2]")).toBe(true);
    expect(isXPath("data|accounts|?=1|id")).toBe(false);
    expect(isXPath("//span[@id=")).toBe(false);
    expect(isXPath("")).toBe(false);
  });
});

describe("locateHtmlXPath", () => {
  test.each([
    ["//p[@id='a']", "x\r\ny"],
    ["//span[@id='b']", "z"],
    ["//*[@title='1>2']", "z"],
    ["//script[@id='s']", '{"k":"<b>v</b>"}'],
    ["//tr[td[1]='USD']/td[2]", "250"],
    ["//noscript//div[@id='n']", "n"],
    // the second <html> tag only adds attributes to the element
    ["//html", PAGE.slice(PAGE.indexOf("<html>") + "<html>".length, PAGE.lastIndexOf("</html>"))],
  ])("locates %s like jsdom", (xpath, value) => {
    expect(innerSourceOf(PAGE, xpath)).toBe(value);
    expect(locateHtmlXPath(PAGE, xpath)).toEqual(locateWithJsdom(PAGE, xpath));
  });

  test("locates the first element in document order", () => {
    const page = '<div><span class="v">1</span></div><span class="v">2</span>';
    expect(innerSourceOf(page, "//span[@class='v']")).toBe("1");
    expect(innerSourceOf(page, "(//span[@class='v'])[2]")).toBe("2");
  });

  test("yields byte offsets for a byte string", () => {
    const text = '<p id="c">北京</p>';
    const bytes = String.fromCharCode(...new TextEncoder().encode(text));
    expect(innerSourceOf(text, "//p[@id='c']")).toBe("北京");
    expect(innerSourceOf(bytes, "//p[@id='c']")).toHaveLength(6);
  });

  test.each([
    ["//span[@id='none']", "selects no element"],
    ["count(//p)", "selects no element"],
    ["//br", "selects an element without an end tag"],
    ["//span[@id=", "is not an XPath"],
  ])("%s throws HtmlXPathError: %s", (xpath, reason) => {
    let thrown: unknown;
    try {
      locateHtmlXPath(PAGE, xpath);
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(HtmlXPathError);
    expect(thrown).toMatchObject({
      name: "HtmlXPathError",
      xpath,
      reason,
      message: `${xpath} ${reason}`,
    });
  });
});

describe("htmlTextRuns", () => {
  test("returns the text between markup, with offsets", () => {
    expect(htmlTextRuns('<p id="a">x</p>\r\n<!-- c --><b>y &amp; z</b>')).toEqual([
      { text: "x", at: 10 },
      { text: "\r\n", at: 15 },
      { text: "y &amp; z", at: 30 },
    ]);
  });

  test("treats markup the tree builder drops as markup", () => {
    const runs = htmlTextRuns(PAGE);
    const texts = runs.map((run) => run.text);
    expect(texts).toContain("x\r\ny");
    expect(texts).toContain('{"k":"<b>v</b>"}');
    expect(texts).toContain("USD");
    let rest = "";
    let at = 0;
    for (const run of runs) {
      rest += PAGE.slice(at, run.at);
      at = run.at + run.text.length;
    }
    expect(rest + PAGE.slice(at)).toBe(
      '<!doctype html><html><html lang="en"><head><title></title></head><body></div><p id="a"></p>' +
        '<span id="b" title="1>2" @click="go" :bound="v"></span><!-- over\r\ntwo lines, with <b>markup</b> -->' +
        '<script id="s"></script><noscript><div id="n"></div></noscript><table><tr><td></td><td></td></tr></table>' +
        "<br></body></html>",
    );
  });
});

describe("maskHtmlText", () => {
  test("keeps markup in place", () => {
    const masked = maskHtmlText(PAGE, "1");
    expect(masked).toHaveLength(PAGE.length);
    expect(masked).toContain('<span id="b" title="1>2" @click="go" :bound="v">1</span>');
    expect(masked).toContain("<!-- over\r\ntwo lines, with <b>markup</b> -->");
    expect(masked).toContain('<script id="s">' + "1".repeat(16) + "</script>");
    expect(masked).toContain("<td>111</td><td>111</td>");
    expect(masked).not.toContain("x\r\ny");
    for (const xpath of [
      "//p[@id='a']",
      "//script[@id='s']",
      "//html",
      "//head",
      "//body",
      "//tr/td[2]",
    ])
      expect(locateHtmlXPath(masked, xpath)).toEqual(locateHtmlXPath(PAGE, xpath));
  });

  test("keeps whitespace-only text and dropped tags", () => {
    const page =
      '<!doctype html><html><html lang="en"><head><title>t</title></head>\n' +
      "<body></div><p>a</p>\n<table>\n<tr><td>USD</td></tr>\n</table></body></html>\n";
    expect(maskHtmlText(page, "1")).toBe(
      '<!doctype html><html><html lang="en"><head><title>1</title></head>\n' +
        "<body></div><p>1</p>\n<table>\n<tr><td>111</td></tr>\n</table></body></html>\n",
    );
  });
});

# Security

## Reporting a vulnerability

Please report security issues by email to info@zkpass.org, not in a public issue.

Include the package version, a document and XPath that reproduce the problem, what the package
returns or throws, and the impact you see. You will get an acknowledgement within a week. Confirmed
reports are fixed in a release and published as a GitHub security advisory, crediting the reporter
unless they ask otherwise.

## Versions

Security fixes go into the latest release on npm. Offsets depend on the pinned versions of parse5,
xpath and @xmldom/xmldom, so programs that must agree on offsets must run the same version of this
package. CHANGELOG.md says which releases changed a pinned version.

## Scope

The code in this repository as published on npm as `@zkpass/html-xpath`. The package parses
untrusted HTML. A document that produces wrong offsets for an XPath, an exception other than
`HtmlXPathError`, or running time out of proportion to its size is in scope.

## Known limitations

- XPath 1.0 only, as implemented by the `xpath` package.
- An element without an end tag in the source (a void element, an implicitly closed element) has no
  location.
- Offsets are indices into the string passed in. A UTF-8 document passed as a JavaScript string
  gives UTF-16 code unit offsets; pass one character per byte for byte offsets.
- The last parsed document stays referenced until the next call.

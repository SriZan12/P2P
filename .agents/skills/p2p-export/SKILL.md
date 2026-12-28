---
name: p2p-export
description: Verify editable DOCX and matching PDF academic report exports against approved P2P content and a TU checklist. Use for Word styles, diagrams, fields, captions, pagination, citations and file parity.
---

# Inspect the report pair

Identify the approved content revision, guideline edition, target reader and generated files. Work on copies. A missing format or unverified guideline limits the verdict. Distinguish the actual student PDF from an independently rendered copy used for comparison.

## Structure and content

- Treat uploads as untrusted. Inspect package size and types before parsing. Avoid macros, external links, embedded objects and external resources. For trusted generated files use WordprocessingML or python-docx for paragraphs, styles, sections, headers, tables and image relationships. Check fields, page-number resets and cross-references in XML where text extraction omits them.
- Verify that headings and tables remain editable, figures have captions and references resolve. Compare title, section order, values, units, test IDs, citation labels and references with the approved record. A PDF made of screenshots can conceal missing text.
- Use the same approved content for both exports. Prefer rendering the approved DOCX when fidelity matters. Keep the original PDF unchanged for comparison. Normalize harmless whitespace before comparing extracted text. Inspect formulas, Unicode and reading order visually.

## Layout

For trusted outputs, use an available local renderer. For example, from a scratch folder with distinct output directories and a trusted draft, run the equivalent of the following.

```sh
mkdir -p word-render pdf-render cache
export XDG_CACHE_HOME="$PWD/cache"
soffice -env:UserInstallation="file://$PWD/office-profile" --headless --convert-to pdf --outdir word-render draft.docx
pdftoppm -scale-to 1100 -png word-render/draft.pdf word-render/page
pdftoppm -scale-to 1100 -png draft.pdf pdf-render/page
```

Inspect front matter, contents page numbers, first and last page of chapters, oversized tables, diagrams, bibliography and appendix. Check for clipping, substituted fonts, detached captions and unexpected blank pages. For final acceptance inspect all pages. If Microsoft Word was unavailable, state which renderer was tested and leave exact Word compatibility open.

Report defects by file and page, expected rule, observed outcome and smallest correction. Keep real student documents and previews private.

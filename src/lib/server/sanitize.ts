import "server-only";
import sanitizeHtml from "sanitize-html";

/** CSS values allowed in style="" (colours from the editor's palettes, and text alignment). */
const COLOR = [/^#[0-9a-f]{3,8}$/i, /^rgba?\(\s*[\d.]+%?\s*,\s*[\d.]+%?\s*,\s*[\d.]+%?\s*(,\s*[\d.]+\s*)?\)$/i, /^inherit$/];

/** MathML that KaTeX writes for formulas (public pages draw maths without scripts). */
const MATHML = ["math", "semantics", "annotation", "mrow", "mi", "mo", "mn", "ms", "mtext", "mspace", "msup", "msub", "msubsup", "mfrac", "msqrt", "mroot", "mover", "munder", "munderover", "mtable", "mtr", "mtd", "mstyle", "mpadded", "mphantom", "menclose"];
const MATHML_ATTRS = ["xmlns", "display", "mathvariant", "stretchy", "fence", "separator", "lspace", "rspace", "accent", "accentunder", "encoding", "columnalign", "rowspacing", "columnspacing", "width", "height", "depth", "linethickness", "scriptlevel", "displaystyle", "minsize", "maxsize", "movablelimits", "notation"];

/** Allowlist for HTML rendered from Tiptap JSON (public doc pages, emails). */
export function cleanHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "h1", "h2", "h3", "h4", "p", "br", "hr", "strong", "em", "s", "u", "code", "pre", "blockquote",
      "ul", "ol", "li", "a", "img", "table", "thead", "tbody", "tr", "th", "td", "span", "div", "label", "input", "mark",
      "sub", "sup", "details", "summary", "ruby", "rt", "rp", "iframe", "audio",
      ...MATHML,
    ],
    allowedAttributes: {
      a: ["href", "title", "rel", "target"],
      img: ["src", "alt", "title", "width", "height"],
      span: ["data-type", "data-id", "data-label", "class", "style"],
      mark: ["style", "data-color"],
      p: ["style"],
      h1: ["style", "id"],
      h2: ["style", "id"],
      h3: ["style", "id"],
      li: ["data-type", "data-checked"],
      ul: ["data-type"],
      div: ["data-type", "class", "data-markdown-file-id", "data-markdown-preview", "data-markdown-source", "data-markdown-loaded", "data-markdown-input"],
      details: ["open", "class"],
      input: ["type", "checked", "disabled"],
      td: ["colspan", "rowspan"],
      th: ["colspan", "rowspan"],
      code: ["class"],
      pre: ["class"],
      iframe: ["src", "width", "height", "allowfullscreen", "allow", "frameborder", "title"],
      audio: ["src", "controls", "preload"],
      ...Object.fromEntries(MATHML.map((t) => [t, MATHML_ATTRS])),
    },
    allowedStyles: {
      "*": { color: COLOR, "background-color": COLOR, "text-align": [/^(left|right|center|justify)$/] },
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["https", "http"], audio: ["https", "http"], iframe: ["https"] },
    // Video embeds only from the players the editor makes.
    allowedIframeHostnames: ["www.youtube-nocookie.com", "www.youtube.com", "player.twitch.tv", "clips.twitch.tv"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer nofollow", target: "_blank" }),
      input: (tagName, attribs) => ({ tagName, attribs: { ...attribs, disabled: "disabled" } }),
    },
  });
}

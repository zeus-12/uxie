import { createHash } from "node:crypto";

import { Readability } from "@mozilla/readability";
import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";

const BLOCK_SELECTOR = "p,h1,h2,h3,h4,h5,h6,li,blockquote,pre,figcaption,td,th";

const absoluteUrl = (value: string, baseUrl: string) => {
  try {
    const url = new URL(value, baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString();
  } catch {
    return "";
  }
};

const ALLOWED_TAGS = [
  "article",
  "section",
  "div",
  "p",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "a",
  "figure",
  "figcaption",
  "img",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "hr",
  "br",
  "sup",
  "sub",
];

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
  a: ["href", "title"],
  img: ["src", "alt", "title", "width", "height"],
  th: ["colspan", "rowspan", "scope"],
  td: ["colspan", "rowspan"],
};

const removeUnlistedAttributes = (element: Element) => {
  const allowed = ALLOWED_ATTRIBUTES[element.localName] ?? [];
  element
    .getAttributeNames()
    .filter((name) => !allowed.includes(name))
    .forEach((name) => element.removeAttribute(name));
};

const normalizeLink = (link: Element, baseUrl: string) => {
  const href = absoluteUrl(link.getAttribute("href") ?? "", baseUrl);
  if (!href) return link.remove();
  link.setAttribute("href", href);
  link.setAttribute("rel", "noopener noreferrer");
  link.setAttribute("target", "_blank");
};

const normalizeImage = (image: Element, baseUrl: string) => {
  const src = absoluteUrl(image.getAttribute("src") ?? "", baseUrl);
  if (!src) return image.remove();
  image.setAttribute("src", src);
  image.setAttribute("loading", "lazy");
};

const sanitizeArticleHtml = (html: string, baseUrl: string) => {
  const main = createDOMPurify(new JSDOM("").window).sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR: Object.values(ALLOWED_ATTRIBUTES).flat(),
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    RETURN_DOM: true,
  });
  if (!main) return "";

  main.querySelectorAll("*").forEach(removeUnlistedAttributes);
  main.querySelectorAll("a").forEach((link) => normalizeLink(link, baseUrl));
  main
    .querySelectorAll("img")
    .forEach((image) => normalizeImage(image, baseUrl));

  Array.from(main.querySelectorAll(BLOCK_SELECTOR))
    .filter((element) => !element.querySelector(BLOCK_SELECTOR))
    .forEach((element, index) => {
      element.setAttribute("data-uxie-block-id", `block-${index + 1}`);
    });

  return main.innerHTML;
};

export type ExtractedArticle = {
  title: string;
  byline: string | null;
  siteName: string | null;
  excerpt: string | null;
  canonicalUrl: string;
  coverImageUrl: string;
  wordCount: number;
  contentHtml: string;
  textContent: string;
  contentHash: string;
};

export const extractArticle = ({
  html,
  url,
}: {
  html: string;
  url: string;
}): ExtractedArticle => {
  const dom = new JSDOM(html, { url });
  const document = dom.window.document;
  const canonicalUrl = absoluteUrl(
    document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ??
      url,
    url,
  );
  const coverImageUrl = absoluteUrl(
    document.querySelector<HTMLMetaElement>('meta[property="og:image"]')
      ?.content ?? "",
    url,
  );
  const article = new Readability(document).parse();

  if (!article?.title || !article.content || !article.textContent) {
    throw new Error("Uxie could not find a readable article on this page.");
  }

  const textContent = article.textContent.replace(/\s+/g, " ").trim();
  const wordCount = textContent.split(/\s+/).filter(Boolean).length;
  if (wordCount < 30) {
    throw new Error(
      "This page does not contain enough article text to import.",
    );
  }

  const contentHtml = sanitizeArticleHtml(article.content, url);
  if (!contentHtml) {
    throw new Error("Uxie could not create a safe reader view for this page.");
  }

  return {
    title: article.title.trim(),
    byline: article.byline?.trim() || null,
    siteName: article.siteName?.trim() || null,
    excerpt: article.excerpt?.trim() || null,
    canonicalUrl: canonicalUrl || url,
    coverImageUrl,
    wordCount,
    contentHtml,
    textContent,
    contentHash: createHash("sha256").update(contentHtml).digest("hex"),
  };
};

export const getArticleBlockText = ({
  contentHtml,
  blockId,
}: {
  contentHtml: string;
  blockId: string;
}) => {
  const dom = new JSDOM(`<main>${contentHtml}</main>`);
  return (
    dom.window.document.querySelector(`[data-uxie-block-id="${blockId}"]`)
      ?.textContent ?? null
  );
};

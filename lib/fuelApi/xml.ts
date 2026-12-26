const XML_ENTITY: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  "#39": "'",
  "#x27": "'",
};

export function decodeXml(value: string): string {
  return value.replace(
    /&(amp|lt|gt|quot|apos|#39|#x27);/gi,
    (entity, name: string) => XML_ENTITY[name.toLowerCase()] ?? entity,
  );
}

export function readXmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
  return match?.[1] ? decodeXml(match[1].trim()) : "";
}

export function splitXmlItems(xml: string): string[] {
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)].map(
    (match) => match[1] ?? "",
  );
}

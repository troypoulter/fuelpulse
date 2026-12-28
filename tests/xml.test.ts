import { describe, expect, it } from "vitest";
import { decodeXml, readXmlTag } from "../lib/fuelApi/xml";

describe("decodeXml", () => {
  it("decodes standard entities in one pass", () => {
    expect(decodeXml("&lt;tag&gt;")).toBe("<tag>");
    expect(decodeXml("&quot;hi&quot;")).toBe('"hi"');
    expect(decodeXml("Tom &amp; Jerry")).toBe("Tom & Jerry");
  });

  it("does not double-unescape encoded ampersands", () => {
    expect(decodeXml("&amp;lt;")).toBe("&lt;");
    expect(decodeXml("&amp;amp;")).toBe("&amp;");
  });

  it("decodes apos aliases", () => {
    expect(decodeXml("it&#39;s")).toBe("it's");
    expect(decodeXml("it&#x27;s")).toBe("it's");
  });
});

describe("readXmlTag", () => {
  it("returns decoded tag text", () => {
    const block = "<title>&amp;amp; Fuel</title>";
    expect(readXmlTag(block, "title")).toBe("&amp; Fuel");
  });
});

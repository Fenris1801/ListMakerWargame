import { XMLParser } from 'fast-xml-parser';
import { unzipSync } from 'fflate';

export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  textNodeName: 'text',
  preserveOrder: true,
  trimValues: true,
  htmlEntities: true,
  parseAttributeValue: false,
  parseTagValue: false,
});

type RawNode = Record<string, unknown>;

function convert(raw: RawNode): XmlNode | null {
  const tag = Object.keys(raw).find(k => k !== ':@' && k !== 'text');
  if (tag === undefined) return null; // bare text node
  const attrs: Record<string, string> = {};
  const rawAttrs = raw[':@'] as Record<string, unknown> | undefined;
  if (rawAttrs) for (const [k, v] of Object.entries(rawAttrs)) attrs[k] = String(v);
  const children: XmlNode[] = [];
  let text = '';
  for (const child of raw[tag] as RawNode[]) {
    if ('text' in child) text += String(child.text);
    else {
      const node = convert(child);
      if (node) children.push(node);
    }
  }
  return { tag, attrs, children, text };
}

export function parseXml(xml: string): XmlNode {
  const parsed = parser.parse(xml) as RawNode[];
  for (const raw of parsed) {
    if ('?xml' in raw) continue;
    const node = convert(raw);
    if (node) return node;
  }
  throw new Error('XML document has no root element');
}

export function loadDocumentBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    const files = unzipSync(bytes);
    const first = Object.values(files)[0];
    if (!first) throw new Error('Zip archive is empty');
    return new TextDecoder('utf-8').decode(first);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

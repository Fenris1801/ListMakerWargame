import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadDocumentBytes, parseXml, type XmlNode } from './xml';
import { zipSingle } from './__fixtures__/make-zip';

const DIR = 'public/games/trench-crusade/bsdata/';

function findFirst(n: XmlNode, pred: (n: XmlNode) => boolean): XmlNode | undefined {
  if (pred(n)) return n;
  for (const c of n.children) {
    const f = findFirst(c, pred);
    if (f) return f;
  }
  return undefined;
}

test('parses the gameSystem root attributes', () => {
  const root = parseXml(readFileSync(DIR + 'Trench Crusade.gst', 'utf-8'));
  expect(root.tag).toBe('gameSystem');
  expect(root.attrs.id).toBe('sys-4f3d-c5c9-7df1-ad01');
  expect(root.attrs.name).toBe('Trench Crusade');
});
test('a characteristic node keeps its text and typeId', () => {
  const root = parseXml(readFileSync(DIR + 'New Antioch.cat', 'utf-8'));
  const c = findFirst(root, n => n.tag === 'characteristic' && n.attrs.name === 'Movement');
  expect(c?.attrs.typeId).toBeTruthy();
  expect(c?.text).toContain('"/Infantry');
});
test('loadDocumentBytes inflates a zipped document', () => {
  const xml = '<catalogue id="x" name="Z"/>';
  expect(loadDocumentBytes(zipSingle('Z.cat', xml))).toBe(xml);
});
test('loadDocumentBytes passes plain XML through unchanged', () => {
  const xml = '<catalogue id="x" name="Z"/>';
  expect(loadDocumentBytes(new TextEncoder().encode(xml))).toBe(xml);
});

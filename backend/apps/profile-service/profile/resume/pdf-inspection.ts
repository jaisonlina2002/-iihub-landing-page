import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFInvalidObject,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFObject,
  PDFRef,
  PDFStream,
  PDFString,
} from 'pdf-lib';

export type PdfInspectionFailure = 'unreadable' | 'unsafe' | 'ambiguous' | 'limit';

export class PdfInspectionError extends Error {
  constructor(readonly reason: PdfInspectionFailure) {
    super(`PDF inspection failed: ${reason}`);
    this.name = 'PdfInspectionError';
  }
}

const MAX_INDIRECT_OBJECTS = 10_000;
const MAX_VISITS = 50_000;
const MAX_DEPTH = 64;

const REFUSED_KEYS = new Set([
  'AA',
  'JS',
  'JavaScript',
  'XFA',
  'EmbeddedFiles',
  'EF',
  'AF',
  'RichMediaContent',
  'RichMediaSettings',
]);

const REFUSED_TYPES = new Set([
  'EmbeddedFile',
  'Filespec',
  'FileAttachment',
  'RichMedia',
  '3D',
  'Movie',
  'Screen',
  'Sound',
  'Rendition',
  'PS',
]);

const REFUSED_ACTIONS = new Set([
  'JavaScript',
  'Launch',
  'GoToR',
  'GoToE',
  'SubmitForm',
  'ImportData',
  'Rendition',
  'RichMediaExecute',
  'ResetForm',
  'Hide',
  'SetOCGState',
  'Sound',
  'Movie',
  'Thread',
  'Trans',
  'Named',
]);

function isPlainMailto(uri: string): boolean {
  const match = /^mailto:([a-z0-9_+'~.-]+)@([a-z0-9.-]+)$/i.exec(uri);
  if (!match) return false;
  const [, local, domain] = match;
  if (
    local.length > 64 || domain.length > 253 || local.length + domain.length + 1 > 254 ||
    local.startsWith('.') || local.endsWith('.') || local.includes('..')
  ) return false;
  const labels = domain.split('.');
  return labels.length >= 2 &&
    labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

/**
 * An additional, conservative denial layer, not a PDF security validator.
 * pdf-lib may recover malformed syntax, overwrite duplicate keys or interpret
 * a document differently from another PDF reader. It also decodes object
 * streams before these traversal limits apply. Keep the existing raw guard
 * and run this in the resource-limited processor, not as the only protection.
 */
export async function inspectPdfStructure(bytes: Uint8Array): Promise<void> {
  let document: PDFDocument;
  try {
    document = await PDFDocument.load(bytes, {
      ignoreEncryption: false,
      throwOnInvalidObject: true,
      updateMetadata: false,
    });
  } catch {
    throw new PdfInspectionError('unreadable');
  }

  const { context } = document;
  const objects = context.enumerateIndirectObjects();
  if (objects.length > MAX_INDIRECT_OBJECTS) throw new PdfInspectionError('limit');

  const resolve = (object: PDFObject): PDFObject => {
    const seen = new Set<PDFRef>();
    let current = object;
    while (current instanceof PDFRef) {
      if (seen.has(current) || seen.size >= MAX_DEPTH) {
        throw new PdfInspectionError('ambiguous');
      }
      seen.add(current);
      const next = context.lookup(current);
      if (!next) throw new PdfInspectionError('ambiguous');
      current = next;
    }
    return current;
  };

  const nameOf = (object: PDFObject): string => {
    const value = resolve(object);
    if (!(value instanceof PDFName)) throw new PdfInspectionError('ambiguous');
    const name = value.decodeText();
    // pdf-lib 1.17.1 does not consistently decode lowercase name escapes.
    if (name.includes('#')) throw new PdfInspectionError('ambiguous');
    return name;
  };

  const root = context.lookup(context.trailerInfo.Root);
  if (!(root instanceof PDFDict)) throw new PdfInspectionError('unreadable');
  const rootType = root.get(PDFName.of('Type'));
  if (!rootType || nameOf(rootType) !== 'Catalog') {
    throw new PdfInspectionError('unreadable');
  }

  let pageReferences: Set<string> | undefined;
  let linkAnnotations: Set<PDFDict> | undefined;
  let linkActions: Set<PDFDict> | undefined;
  const collectLinkAnnotations = (): void => {
    if (linkAnnotations && linkActions) return;
    const annotations = new Set<PDFDict>();
    const actions = new Set<PDFDict>();
    let pages: ReturnType<PDFDocument['getPages']>;
    try {
      pages = document.getPages();
    } catch {
      throw new PdfInspectionError('unreadable');
    }
    let visited = 0;
    for (const page of pages) {
      const raw = page.node.get(PDFName.of('Annots'));
      if (!raw) continue;
      const entries = resolve(raw);
      if (!(entries instanceof PDFArray)) throw new PdfInspectionError('ambiguous');
      visited += entries.size();
      if (visited > MAX_VISITS) throw new PdfInspectionError('limit');
      for (let index = 0; index < entries.size(); index += 1) {
        const annotation = resolve(entries.get(index));
        if (!(annotation instanceof PDFDict)) throw new PdfInspectionError('ambiguous');
        const type = annotation.get(PDFName.of('Type'));
        const subtype = annotation.get(PDFName.of('Subtype'));
        if ((type && nameOf(type) !== 'Annot') || !subtype || nameOf(subtype) !== 'Link') continue;
        const value = annotation.get(PDFName.of('A'));
        if (!value) continue;
        const action = resolve(value);
        if (!(action instanceof PDFDict)) throw new PdfInspectionError('ambiguous');
        annotations.add(annotation);
        actions.add(action);
      }
    }
    linkAnnotations = annotations;
    linkActions = actions;
  };

  const inspectDestination = (object: PDFObject): void => {
    const target = resolve(object);
    if (target instanceof PDFName) {
      if (!nameOf(target)) throw new PdfInspectionError('ambiguous');
      return;
    }
    if (target instanceof PDFString || target instanceof PDFHexString) {
      if (!target.decodeText()) throw new PdfInspectionError('ambiguous');
      return;
    }
    if (!(target instanceof PDFArray) || target.size() < 2) {
      throw new PdfInspectionError('ambiguous');
    }
    const pageRef = target.get(0);
    if (!(pageRef instanceof PDFRef)) throw new PdfInspectionError('ambiguous');
    if (!pageReferences) {
      try {
        pageReferences = new Set(document.getPages().map((page) => page.ref.toString()));
      } catch {
        throw new PdfInspectionError('unreadable');
      }
    }
    if (!pageReferences.has(pageRef.toString())) throw new PdfInspectionError('ambiguous');
    const fit = nameOf(target.get(1));
    const parameterCounts: Readonly<Record<string, number>> = {
      XYZ: 3, Fit: 0, FitH: 1, FitV: 1, FitR: 4, FitB: 0, FitBH: 1, FitBV: 1,
    };
    const count = parameterCounts[fit];
    if (count === undefined || target.size() !== count + 2) {
      throw new PdfInspectionError('ambiguous');
    }
    for (let index = 2; index < target.size(); index += 1) {
      const value = resolve(target.get(index));
      if (value === PDFNull && fit !== 'FitR') continue;
      if (!(value instanceof PDFNumber) || !Number.isFinite(value.asNumber())) {
        throw new PdfInspectionError('ambiguous');
      }
    }
  };

  const inspectAction = (object: PDFObject, context: 'open' | 'attached' | 'standalone', parent?: PDFDict): void => {
    const action = resolve(object);
    if (!(action instanceof PDFDict)) throw new PdfInspectionError('ambiguous');
    if (action.has(PDFName.of('Next'))) throw new PdfInspectionError('unsafe');
    const subtype = action.get(PDFName.of('S'));
    if (!subtype) throw new PdfInspectionError('ambiguous');
    const kind = nameOf(subtype);
    if (kind === 'GoTo') {
      const destination = action.get(PDFName.of('D'));
      if (!destination) throw new PdfInspectionError('ambiguous');
      inspectDestination(destination);
      return;
    }
    if (kind === 'URI' && context !== 'open') {
      const uriObject = action.get(PDFName.of('URI'));
      if (!uriObject) throw new PdfInspectionError('ambiguous');
      const uri = resolve(uriObject);
      if (!(uri instanceof PDFString) && !(uri instanceof PDFHexString)) {
        throw new PdfInspectionError('ambiguous');
      }
      const text = uri.decodeText();
      let parsed: URL;
      try {
        parsed = new URL(text);
      } catch {
        throw new PdfInspectionError('unsafe');
      }
      if (parsed.protocol === 'mailto:') {
        if (!isPlainMailto(text)) throw new PdfInspectionError('unsafe');
        collectLinkAnnotations();
        const isClickable = context === 'attached'
          ? parent !== undefined && linkAnnotations?.has(parent)
          : linkActions?.has(action);
        if (!isClickable) throw new PdfInspectionError('unsafe');
        return;
      }
      if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
        throw new PdfInspectionError('unsafe');
      }
      return;
    }
    throw new PdfInspectionError('unsafe');
  };

  // Tagged PDFs give structure elements an /A of attribute objects
  // (`<< /O /Layout ... >>`, or an array of them with revision numbers). One
  // names its owner (/O) and has no /S, so no reader runs it as an action.
  // Everything else under /A is still judged as an action.
  const isStructureAttributes = (target: PDFObject): boolean => {
    const isAttribute = (item: PDFObject) =>
      item instanceof PDFDict && item.has(PDFName.of('O')) && !item.has(PDFName.of('S'));
    if (target instanceof PDFDict) return isAttribute(target);
    if (!(target instanceof PDFArray) || target.size() === 0) return false;
    for (let index = 0; index < target.size(); index += 1) {
      const item = resolve(target.get(index));
      if (item instanceof PDFNumber && Number.isInteger(item.asNumber())) continue;
      if (!isAttribute(item)) return false;
    }
    return true;
  };

  const seen = new Set<PDFObject>();
  const pending: { object: PDFObject; depth: number }[] = objects.map(
    ([, object]) => ({ object, depth: 0 }),
  );
  let visits = 0;
  const enqueue = (object: PDFObject, depth: number) => {
    if (depth > MAX_DEPTH || pending.length + visits >= MAX_VISITS) {
      throw new PdfInspectionError('limit');
    }
    pending.push({ object, depth });
  };
  while (pending.length > 0) {
    const item = pending.pop()!;
    if (item.depth > MAX_DEPTH || ++visits > MAX_VISITS) {
      throw new PdfInspectionError('limit');
    }
    const object = resolve(item.object);
    if (object instanceof PDFInvalidObject) throw new PdfInspectionError('unreadable');
    if (object instanceof PDFName) {
      nameOf(object);
      continue;
    }
    if (seen.has(object)) continue;
    seen.add(object);

    if (object instanceof PDFArray) {
      for (let index = 0; index < object.size(); index += 1) {
        enqueue(object.get(index), item.depth + 1);
      }
      continue;
    }
    const dictionary = object instanceof PDFStream ? object.dict : object;
    if (!(dictionary instanceof PDFDict)) continue;

   const type = dictionary.get(PDFName.of('Type'));
const subtype = dictionary.get(PDFName.of('Subtype'));
const actionType = dictionary.get(PDFName.of('S'));

if (type && REFUSED_TYPES.has(nameOf(type))) {
  throw new PdfInspectionError('unsafe');
}

if (subtype && REFUSED_TYPES.has(nameOf(subtype))) {
  throw new PdfInspectionError('unsafe');
}

if (actionType) {
  const resolvedActionType = resolve(actionType);

  if (!(resolvedActionType instanceof PDFName)) {
    if (!(object instanceof PDFStream)) {
      throw new PdfInspectionError('ambiguous');
    }
  } else if (REFUSED_ACTIONS.has(nameOf(resolvedActionType))) {
    throw new PdfInspectionError('unsafe');
  }
}

if (type && nameOf(type) === 'Action') {
  inspectAction(dictionary, 'standalone');
}
    for (const [key, value] of dictionary.entries()) {
      const name = nameOf(key);
      if (REFUSED_KEYS.has(name)) throw new PdfInspectionError('unsafe');
      if (name === 'OpenAction') {
        const target = resolve(value);
        if (target instanceof PDFDict) inspectAction(target, 'open');
        else inspectDestination(target);
      } else if (name === 'A') {
        const target = resolve(value);
        if (!isStructureAttributes(target)) inspectAction(target, 'attached', dictionary);
      }
      enqueue(value, item.depth + 1);
    }
  }
}

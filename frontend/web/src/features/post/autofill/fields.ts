import { isChoiceOptions, schemaFor, selectOptions } from "@/features/post/post-schema";

import type { AutofillField } from "./autofill";

/**
 * The selected type's own fields, as the auto-fill engine needs them: key,
 * label, kind and — for select / choice fields — exactly the options the
 * form offers, so a detected value can only ever be one of them.
 */
export function fieldsForAutofill(typeId: string): AutofillField[] {
  return schemaFor(typeId).fields.map((field) => {
    if (field.kind === "select") {
      // A select lists plain strings, or { value, label } pairs (project status, IP, access).
      const options = field.options && isChoiceOptions(field.options)
        ? field.options.map((o) => ({ value: o.value, label: o.label }))
        : selectOptions(field).map((o) => ({ value: o, label: o }));
      return { key: field.key, label: field.label, kind: field.kind, multiple: field.multiple === true, options, personMode: field.personMode };
    }
    if (field.kind === "choice" && field.options && isChoiceOptions(field.options)) {
      return {
        key: field.key,
        label: field.label,
        kind: field.kind,
        options: field.options.map((o) => ({ value: o.value, label: o.label })),
        personMode: field.personMode,
      };
    }
    // A date-time is filled as its date (the time stays for the author); a map location as a link.
    const kind = field.kind === "datetime" ? "date" : field.kind === "map" ? "url" : field.kind;
    return { key: field.key, label: field.label, kind, acceptsEmail: field.acceptsEmail === true, personMode: field.personMode };
  });
}

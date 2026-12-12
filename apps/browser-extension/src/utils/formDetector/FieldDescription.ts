import { getComposedParentElement, getQueryRoot, getShadowHostChain } from '@/utils/ShadowDom';

/*
 * Helpers for fetching attributes and context from form fields to use in form detection and autofill mapping.
 */

/**
 * Short human-readable identifier for an element, used in devLog traces.
 */
export function describeElement(element: Element | null): string {
  if (!element) {
    return '<null>';
  }
  const id = element.id ? `#${element.id}` : '';
  const name = element.getAttribute('name') ? `[name=${element.getAttribute('name')}]` : '';
  const cls = element.className && typeof element.className === 'string' ? `.${element.className.trim().split(/\s+/).slice(0, 3).join('.')}` : '';
  return `${element.tagName.toLowerCase()}${id}${name}${cls}`;
}

/**
 * Get the custom-element hosts that describe the given input, innermost first.
 *
 * A text field component such as `<x-text-input name="username" autocomplete="username">` keeps every identifying attribute
 * (and the `<span slot="label">` text) on the host, while the real `<input>` inside its shadow root carries none of it.
 * Only hosts wrapping exactly one input are returned, so attributes are never borrowed from a component that renders several fields.
 */
export function getDescribingHosts(input: HTMLElement): HTMLElement[] {
  return getShadowHostChain(input).filter(host => {
    const shadowRoot = (host as HTMLElement & { shadowRoot?: ShadowRoot }).shadowRoot;
    return shadowRoot != null && shadowRoot.querySelectorAll('input, textarea').length === 1;
  }) as HTMLElement[];
}

/**
 * The first non-empty value of the named attributes on the input or its describing hosts, in lowercase; empty when none is set.
 */
export function readFieldAttribute(input: HTMLElement, describingHosts: HTMLElement[], ...names: string[]): string {
  for (const element of [input, ...describingHosts]) {
    for (const name of names) {
      const value = element.getAttribute(name);
      if (value) {
        return value.toLowerCase();
      }
    }
  }
  return '';
}

/**
 * The slotted label and helper texts of an element, such as `<span slot="label">Email or username</span>`, in lowercase.
 */
function getSlotLabelTexts(element: HTMLElement): string[] {
  const texts: string[] = [];
  for (const slotEl of Array.from(element.querySelectorAll('[slot="label"], [slot="helper-text"]'))) {
    const slotText = slotEl.textContent?.toLowerCase() ?? '';
    if (slotText) {
      texts.push(slotText);
    }
  }
  // Also check if the element itself is a custom element with slots
  if (element.shadowRoot) {
    for (const slot of Array.from(element.shadowRoot.querySelectorAll('slot[name="label"], slot[name="helper-text"]'))) {
      for (const node of (slot as HTMLSlotElement).assignedNodes()) {
        if (node.textContent) {
          texts.push(node.textContent.toLowerCase());
        }
      }
    }
  }
  return texts;
}

/**
 * The texts that name the field itself, in lowercase: id, name, placeholder, its labels (label elements, aria-label and the slotted
 * labels of its describing hosts) and, for a field without a label, its aria-describedby targets.
 */
export function getFieldTexts(input: HTMLElement, describingHosts: HTMLElement[]): string[] {
  const texts = [input, ...describingHosts]
    .flatMap(element => [element.id, element.getAttribute('name'), element.getAttribute('placeholder')])
    .map(a => a?.toLowerCase() ?? '');

  // Labels pointing at the input (or a describing host) by id or name, labels wrapping it, its aria-label and slotted labels
  const labels: string[] = [];
  for (const element of [input, ...describingHosts]) {
    const labelTarget = element.id || element.getAttribute('name');
    if (labelTarget) {
      const label = getQueryRoot(element).querySelector(`label[for="${labelTarget}"]`);
      if (label) {
        labels.push(label.textContent?.toLowerCase() ?? '');
      }
    }
  }
  for (const label of Array.from((input as HTMLInputElement).labels ?? [])) {
    labels.push(label.textContent?.toLowerCase() ?? '');
  }
  labels.push(readFieldAttribute(input, describingHosts, 'aria-label'));
  for (const host of describingHosts) {
    labels.push(...getSlotLabelTexts(host));
  }
  texts.push(...labels);

  /*
   * A description only counts for a field without a label: it can hold the field's value instead of a hint, such as the selected
   * option a select widget points its aria-describedby at.
   */
  if (labels.every(text => text.trim() === '')) {
    // aria-describedby can contain multiple space-separated IDs, scoped to the tree the input lives in
    for (const descId of readFieldAttribute(input, describingHosts, 'aria-describedby').split(/\s+/).filter(Boolean)) {
      const describedByElement = getQueryRoot(input).getElementById(descId) ?? input.ownerDocument.getElementById(descId);
      if (describedByElement) {
        texts.push(describedByElement.textContent?.toLowerCase() ?? '');
      }
    }
  }

  return texts;
}

/**
 * The lowercased text of the `<label for>` that points at the field's id (or name), or '' without one.
 */
export function getLabelForText(input: HTMLElement): string {
  const key = input.id || input.getAttribute('name');
  if (!key) {
    return '';
  }
  return getQueryRoot(input).querySelector(`label[for="${key}"]`)?.textContent?.toLowerCase() ?? '';
}

/**
 * Label texts near the field that are not tied to it: slotted labels below its parents, a sibling with a label class, the first
 * label up the tree and the neighbouring table cell. Too loose for a dense form, where they pick up the label of the field next to it.
 */
export function getNearbyLabelTexts(input: HTMLElement): string[] {
  const texts: string[] = [];

  // Slotted labels below the input and its parents, up to two levels up
  let slotWalker: HTMLElement | null = input;
  for (let depth = 0; depth < 3 && slotWalker; depth++) {
    texts.push(...getSlotLabelTexts(slotWalker));
    slotWalker = getComposedParentElement(slotWalker) as HTMLElement | null;
  }

  // Sibling elements with a class containing "label"
  const parent = input.parentElement;
  if (parent) {
    for (const sib of Array.from(parent.children)) {
      if (sib !== input && Array.from(sib.classList).some(c => c.toLowerCase().includes('label'))) {
        texts.push(sib.textContent?.toLowerCase() ?? '');
      }
    }
  }

  // Parent label and table cell structure
  let currentElement: HTMLElement | null = input;
  for (let depth = 0; depth < 7 && currentElement; depth++) {
    // Stop if we have too many child elements (near body)
    if (currentElement.children.length > 15) {
      break;
    }

    /*
     * Check for label - search both parent and child elements.
     * Prefer the first label with non-empty text content; some component
     * frameworks (e.g. Salesforce LWC, Lightning) nest an empty
     * slot-only <label for="..."> next to the input while the visible
     * label sits higher up in the wrapper.
     */
    const childLabels = currentElement.querySelectorAll('label');
    let labelTextFound: string | null = null;
    for (const lbl of Array.from(childLabels)) {
      // A label tied to another field is never this field's label (a `for` naming a wrapper, as in Salesforce, still counts)
      const labelTarget = lbl.getAttribute('for');
      const labelledElement = labelTarget ? getQueryRoot(lbl).getElementById(labelTarget) : null;
      if (labelledElement && labelledElement !== input && ['INPUT', 'SELECT', 'TEXTAREA'].includes(labelledElement.tagName)) {
        continue;
      }
      const text = lbl.textContent?.trim() ?? '';
      if (text.length > 0) {
        labelTextFound = text.toLowerCase();
        break;
      }
    }
    if (labelTextFound !== null) {
      texts.push(labelTextFound);
      break;
    }

    // Check for table cell structure: the first other cell in the row
    const td = currentElement.closest('td');
    if (td) {
      const row = td.closest('tr');
      if (row) {
        for (const cell of Array.from(row.querySelectorAll('td'))) {
          if (cell !== td) {
            texts.push(cell.textContent?.toLowerCase() ?? '');
            break;
          }
        }
      }
      break;
    }

    currentElement = currentElement.parentElement;
  }

  return texts;
}

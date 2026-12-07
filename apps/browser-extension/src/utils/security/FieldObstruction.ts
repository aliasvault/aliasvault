import { composedContains } from '@/utils/ShadowDom';

/**
 * Whether a field is scrolled out of view: it has a size, lies horizontally in the viewport and vertically on the page, but
 * above or below what is shown. Covering elements can only be checked for a field in view, so only identity fills accept it.
 */
export function isFieldScrolledOutOfView(field: HTMLElement): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  const rect = field.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const isInViewVertically = centerY >= 0 && centerY <= window.innerHeight;
  return rect.width > 0 && rect.height > 0 && centerX >= 0 && centerX <= window.innerWidth && !isInViewVertically && rect.top + window.scrollY >= 0;
}

/**
 * Whether a field is in the viewport and not covered by another element, so a fill lands where the user can see it.
 */
export function isFieldUnobstructed(field: HTMLElement): boolean {
  if (!field) {
    return true;
  }

  // Skip field validation in test environments where browser APIs may not be available
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.elementsFromPoint) {
    return true;
  }

  const rect = field.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  // Check if field is within viewport
  if (rect.width === 0 || rect.height === 0 ||
      centerX < 0 || centerY < 0 ||
      centerX > window.innerWidth || centerY > window.innerHeight) {
    console.warn('[AliasVault Security] Field outside viewport or zero-sized:', rect);
    return false;
  }

  // Use elementsFromPoint to check what's actually at the field center
  try {
    const elementsAtPoint = document.elementsFromPoint(centerX, centerY);

    if (elementsAtPoint.length === 0) {
      console.warn('[AliasVault Security] No elements found at field center');
      return false;
    }

    /**
     * Check if our field is in the element stack (or its parents/children)
     * @param element - The element to check.
     * @returns True when the element belongs to the field's own composed subtree or its ancestors.
     */
    const isFieldOrRelated = (element: Element): boolean =>
      element === field || composedContains(field, element) || composedContains(element, field);

    const fieldFound = elementsAtPoint.some(isFieldOrRelated);

    if (!fieldFound) {
      console.warn('[AliasVault Security] Field is obstructed by other elements');
      return false;
    }

    // Check for suspicious covering elements
    const suspiciousCovering = elementsAtPoint.slice(0, 3).some(element => {
      if (isFieldOrRelated(element)) {
        return false; // This is our field or related element
      }

      const style = getComputedStyle(element);

      // Check for nearly transparent overlays
      const opacity = parseFloat(style.opacity);
      if (opacity > 0 && opacity < 0.1) {
        console.warn('[AliasVault Security] Nearly transparent overlay detected:', element);
        return true;
      }

      // Check for high z-index elements (potential overlays)
      const zIndex = parseInt(style.zIndex) || 0;
      if (zIndex > 1000000) {
        console.warn('[AliasVault Security] Suspicious high z-index element:', element, zIndex);
        return true;
      }

      // Check for elements covering large areas (potential clickjacking overlays)
      const elementRect = element.getBoundingClientRect();
      if (elementRect.width >= window.innerWidth * 0.8 &&
          elementRect.height >= window.innerHeight * 0.8) {
        console.warn('[AliasVault Security] Large covering element detected:', element);
        return true;
      }

      return false;
    });

    return !suspiciousCovering;
  } catch (error) {
    console.warn('[AliasVault Security] Field validation error:', error);
    return false; // Fail safely
  }
}

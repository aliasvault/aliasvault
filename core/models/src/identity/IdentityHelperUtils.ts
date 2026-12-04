/**
 * Helper utilities for working with identity birth dates in the client UIs.
 */
export class IdentityHelperUtils {
  /**
   * The stored birth date (yyyy-MM-dd) of a value that starts with an ISO date, a time after it allowed; empty when it does not.
   */
  public static normalizeBirthDate(input: string | undefined): string {
    const match = input?.trim().match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
    if (!match || match[0].startsWith('0001-01-01')) {
      return '';
    }

    // No Date parsing of other formats: engines differ, and read 05-03-1990 as May 3.
    const [, year, month, day] = match;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) {
      return '';
    }
    return `${year}-${month}-${day}`;
  }

  /**
   * Whether a value holds a stored birth date (see normalizeBirthDate).
   */
  public static isValidBirthDate(input: string | undefined): boolean {
    return IdentityHelperUtils.normalizeBirthDate(input) !== '';
  }
}

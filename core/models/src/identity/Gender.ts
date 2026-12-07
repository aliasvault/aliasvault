/**
 * Gender values used by generated identities and alias persona fields.
 * Matches the string values produced by the Rust core identity generator.
 */
export enum Gender {
  Male = 'Male',
  Female = 'Female',
  Other = 'Other'
}

/**
 * The gender a stored value stands for, in any case ("female" is {@link Gender.Female}), or undefined.
 */
export function toGender(value: string | null | undefined): Gender | undefined {
  return Object.values(Gender).find(gender => gender.toLowerCase() === value?.trim().toLowerCase());
}

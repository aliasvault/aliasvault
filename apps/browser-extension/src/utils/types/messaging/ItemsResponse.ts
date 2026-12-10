import type { ItemRef } from "@aliasvault/client/database/ItemRef";
import type { ItemTypeIconKey } from "@aliasvault/models/icons";

/**
 * What the in-page autofill popup may know about an item before the user picks it: no passwords, no TOTP secrets.
 */
export type AutofillItemSummary = ItemRef & {
    Name: string,
    /** The logo as an image source, or null to show the type icon. */
    LogoSrc: string | null,
    TypeIcon: ItemTypeIconKey,
    Details: string,
    IsHiddenFromAutofill?: boolean
};

export type ItemsResponse = {
    success: boolean,
    error?: string,
    items?: AutofillItemSummary[],
    recentlySelected?: ItemRef | null
};

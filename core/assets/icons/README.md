# Icons

All icons of the AliasVault apps, one source of truth for every platform.

- `ui/`: UI icons, drawn in `currentColor` so they take the text color.
- `item/`: the list icons of items without a logo: the `ui` glyph of the item type in its color from `colors/palette.json` `itemTypes`, with a 1.25 stroke as they are drawn larger; plus the card brand logos, drawn on a white card the shape of the `credit-card.svg` outline with a neutral gray border.
- `builtin-logo/`: built-in logos a user can pick for an item. The PascalCase form of the file name (`shopping.svg` is `Shopping`) is stored in the vault, never rename one.
- `sources.json`: where each icon comes from. Every icon needs an entry.
- `"androidDrawable": true` on a `ui` icon also generates `ic_ui_<name>.xml` in the Android `res/drawable` folder (stroked `<path>` and `<circle>` icons only).
- `"iosImage": true` on a `ui` icon also generates the template image `ui-<name>` in the iOS app's asset catalog, for native iOS menus that cannot draw an SVG (the item type icons, instead of SF Symbols).

Run `core/assets/sync.sh` (or `node core/models/scripts/generate-icons.cjs`) after editing an icon to generate the catalogs for all platforms
(`core/models/src/icons`, `@aliasvault/models/icons` for TypeScript).

## Sources

See `sources.json` for the full list of the source of each icon.

Licenses that apply: heroicons, Feather, Lucide and Zondicons are MIT or ISC licensed, Material Symbols is Apache 2.0, Simple Icons
(the card brand logos) is CC0. The card brand logos are trademarks of their owners and only show which network a card belongs to.

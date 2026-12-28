import { getSystemField, LogoKinds, type ItemType, type LogoKind } from '@aliasvault/models/vault';

import { multiManifestRendering, type SharedManifest } from '../../sharing/MultiManifestRendering';
import { sharingText } from '../../sharing/SharingView';
import { AliasVaultCsvExportService } from '../../transfer/export/AliasVaultCsvExportService';
import { fromStandardFormat, toStandardFormat } from '../../utilities/DateHelpers';
import { BaseRepository } from '../BaseRepository';
import { scopedKey, type ItemRef } from '../ItemRef';
import { FolderQueries } from '../queries/FolderQueries';
import { AttachmentQueries, FieldDefinitionQueries, FieldHistoryQueries, FieldValueQueries, TotpCodeQueries } from '../queries/ItemQueries';

import type { ExistingFieldValue, ExistingItemData, ItemEnrichment } from '../../transfer/import/writers/ItemEnrichment';
import type { AttachmentEntity, FieldDefinitionEntity, FieldHistoryEntity, FieldValueEntity, FolderEntity, ItemEntity, ItemTagEntity, LogoEntity, PasskeyEntity, TagEntity, TotpCodeEntity, VaultExportData } from '../../transfer/shared/VaultEntities';
import type { IDatabaseClient } from '../BaseRepository';
import type { DbOp } from '../DbOp';
import type { Folder } from './FolderRepository';
import type { LogoRepository } from './LogoRepository';

/**
 * Keep track of what the import already wrote (shared and reused parent objects).
 */
export type ImportWriteSession = {
  /** Ids of the custom field definitions already written. */
  writtenDefinitionIds: Set<string>;
  /** Imported tag ids to the ids of the tags they were written as. */
  tagIds: Map<string, string>;
};

/**
 * Start an empty import write session.
 * @returns The session
 */
export function createImportWriteSession(): ImportWriteSession {
  return { writtenDefinitionIds: new Set(), tagIds: new Map() };
}

/**
 * The ids of one export file, where a row is known by its id alone: every manifest and row id pair gets a new id, as two
 * manifests may hold the same row id.
 * Never use it for a passkey: one without a stored credential id is known to its website by its own id.
 */
class ExportIdMap {
  private readonly ids = new Map<string, string>();

  /**
   * The id of a row in the file, the same one every time it is asked for.
   * @param manifestId - The manifest the row belongs to
   * @param id - The row's id in the vault, or null for a reference to nothing
   * @returns The id in the file, or null
   */
  public idFor<T extends string | null>(manifestId: string, id: T): T | string {
    if (id === null) {
      return id;
    }
    const key = scopedKey(manifestId, id);
    const exportId = this.ids.get(key) ?? crypto.randomUUID();
    this.ids.set(key, exportId);
    return exportId;
  }
}

/**
 * Number the shared manifests whose name another top-level folder has. An import merges folders by name, which would
 * put unrelated items in a folder its owner is about to share again.
 * @param manifests - The shared manifests
 * @param takenNames - The names of the personal top-level folders
 * @returns The manifests under their name in the export
 */
function withUniqueNames(manifests: SharedManifest[], takenNames: string[]): SharedManifest[] {
  const taken = new Set(takenNames.map(name => name.trim().toLowerCase()));
  return manifests.map(manifest => {
    const baseName = manifest.Name || sharingText.sharedFolder;
    let name = baseName;
    for (let number = 2; taken.has(name.trim().toLowerCase()); number++) {
      name = `${baseName} (${number})`;
    }
    taken.add(name.trim().toLowerCase());
    return { ...manifest, Name: name };
  });
}

/** A row of a manifest-scoped child table, with the key of the item it belongs to. */
type ChildRow = { ItemId: string; ManifestId: string };

/** The item child tables a vault reset empties; a merge drops the child rows of a tombstoned item anyway. */
const RESET_CHILD_TABLES = ['Attachments', 'FieldValues', 'FieldHistories', 'TotpCodes', 'Passkeys', 'ItemTags', 'ItemStats'];

/** The other tables whose rows a vault reset tombstones. */
const RESET_TOMBSTONE_TABLES = ['FieldDefinitions', 'Tags', 'Folders'];

/**
 * Repository for the import/export logic: reads whole item graphs for an export and writes imported item graphs
 * with their original timestamps.
 */
export class ImportExportRepository extends BaseRepository {
  /**
   * Constructor for the ImportExportRepository class.
   * @param client - The database client to use for the repository
   * @param logoRepository - The logo repository, to resolve the logo of an imported item
   */
  public constructor(client: IDatabaseClient, private logoRepository: LogoRepository) {
    super(client);
  }

  /**
   * What a vault export reads: the personal manifest and the shared manifests this account may export.
   * @param exportableManifestIds - The manifests this account may export
   * @returns The manifest ids, and the shared manifests among them and whether others are left out
   */
  private *exportScope(exportableManifestIds: string[]): DbOp<{ manifestIds: string[]; exported: SharedManifest[]; leavesOutShared: boolean }> {
    const personalManifestId = yield* this.personalManifestId();
    if (!personalManifestId) {
      throw new Error('This client has no personal manifest recorded yet; sync once before exporting.');
    }
    const exportableIds = new Set(exportableManifestIds.map(id => id.toLowerCase()));
    const shared = yield* this.query<SharedManifest>(FolderQueries.GET_SHARED_MANIFESTS, [personalManifestId]);
    const exported = shared.filter(manifest => exportableIds.has(manifest.ManifestId.toLowerCase()));
    return { manifestIds: [personalManifestId, ...exported.map(manifest => manifest.ManifestId)], exported, leavesOutShared: exported.length < shared.length };
  }

  /**
   * Whether an export leaves out a shared folder.
   * @param exportableManifestIds - The manifests this account may export
   * @returns True when at least one is left out
   */
  public *exportLeavesOutSharedFolders(exportableManifestIds: string[]): DbOp<boolean> {
    return (yield* this.exportScope(exportableManifestIds)).leavesOutShared;
  }

  /**
   * Export the live items of the exported manifests, archived ones included, as an AliasVault CSV file (built from {@link getExportData}).
   * @param exportableManifestIds - The manifests this account may export
   * @returns The CSV file as UTF-8 bytes
   */
  public *exportToCsv(exportableManifestIds: string[]): DbOp<Uint8Array> {
    const data = yield* this.getExportData(exportableManifestIds);
    return AliasVaultCsvExportService.exportItemsToCsv(data.items, data.folders);
  }

  /**
   * Read every live item of the exported manifests with its child rows, plus the folders, tags, custom field definitions
   * and logos the items use. Archived items are included, deleted items (in trash) are not. A shared manifest is
   * exported as the folder it is presented as.
   * @param exportableManifestIds - The manifests this account may export
   * @returns The vault data
   */
  public *getExportData(exportableManifestIds: string[]): DbOp<VaultExportData> {
    const { manifestIds, exported } = yield* this.exportScope(exportableManifestIds);
    const inScope = `IN (${manifestIds.map(() => '?').join(', ')})`;
    const exportIds = new ExportIdMap();

    const itemRows = yield* this.query<{ Id: string; ManifestId: string; Name: string | null; ItemType: string; FolderId: string | null; LogoId: string | null; ArchivedAt: string | null; IsHiddenFromAutofill: number; CreatedAt: string; UpdatedAt: string }>(
      `SELECT Id, ManifestId, Name, ItemType, FolderId, LogoId, ArchivedAt, IsHiddenFromAutofill, CreatedAt, UpdatedAt FROM Items WHERE IsDeleted = 0 AND DeletedAt IS NULL AND ManifestId ${inScope} ORDER BY CreatedAt`,
      manifestIds
    );

    const fieldDefinitionRows = yield* this.query<{ Id: string; ManifestId: string; FieldType: string; Label: string; IsMultiValue: number; IsHidden: number; EnableHistory: number; Weight: number; ApplicableToTypes: string | null; CreatedAt: string; UpdatedAt: string }>(
      `SELECT Id, ManifestId, FieldType, Label, IsMultiValue, IsHidden, EnableHistory, Weight, ApplicableToTypes, CreatedAt, UpdatedAt FROM FieldDefinitions WHERE IsDeleted = 0 AND ManifestId ${inScope}`,
      manifestIds
    );
    const fieldDefinitions = fieldDefinitionRows.map((row): FieldDefinitionEntity => ({
      Id: exportIds.idFor(row.ManifestId, row.Id),
      FieldType: row.FieldType,
      Label: row.Label,
      IsMultiValue: row.IsMultiValue === 1,
      IsHidden: row.IsHidden === 1,
      EnableHistory: row.EnableHistory === 1,
      Weight: row.Weight,
      ApplicableToTypes: row.ApplicableToTypes,
      CreatedAt: fromStandardFormat(row.CreatedAt),
      UpdatedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }));
    const definitionsByKey = new Map(fieldDefinitionRows.map((row, index) => [scopedKey(row.ManifestId, row.Id), fieldDefinitions[index]]));

    const fieldValueRows = yield* this.query<ChildRow & { Id: string; FieldKey: string | null; FieldDefinitionId: string | null; Value: string | null; Weight: number; CreatedAt: string; UpdatedAt: string }>(
      `SELECT fv.Id, fv.ItemId, fv.ManifestId, fv.FieldKey, fv.FieldDefinitionId, fv.Value, fv.Weight, fv.CreatedAt, fv.UpdatedAt FROM FieldValues fv INNER JOIN Items i ON i.Id = fv.ItemId AND i.ManifestId = fv.ManifestId WHERE fv.IsDeleted = 0 AND i.IsDeleted = 0 AND i.DeletedAt IS NULL AND i.ManifestId ${inScope} ORDER BY fv.Weight, fv.ValueIndex`,
      manifestIds
    );
    const fieldValuesByItem = ImportExportRepository.groupByItem(fieldValueRows, (row): FieldValueEntity => ({
      Id: row.Id,
      ItemId: exportIds.idFor(row.ManifestId, row.ItemId),
      FieldKey: row.FieldKey,
      FieldDefinitionId: exportIds.idFor(row.ManifestId, row.FieldDefinitionId),
      FieldDefinition: row.FieldDefinitionId ? definitionsByKey.get(scopedKey(row.ManifestId, row.FieldDefinitionId)) ?? null : null,
      Value: row.Value,
      Weight: row.Weight,
      CreatedAt: fromStandardFormat(row.CreatedAt),
      UpdatedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }));

    const fieldHistoryRows = yield* this.query<ChildRow & { Id: string; FieldKey: string | null; FieldDefinitionId: string | null; ValueSnapshot: string; ChangedAt: string; CreatedAt: string; UpdatedAt: string }>(
      `SELECT fh.Id, fh.ItemId, fh.ManifestId, fh.FieldKey, fh.FieldDefinitionId, fh.ValueSnapshot, fh.ChangedAt, fh.CreatedAt, fh.UpdatedAt FROM FieldHistories fh INNER JOIN Items i ON i.Id = fh.ItemId AND i.ManifestId = fh.ManifestId WHERE fh.IsDeleted = 0 AND i.IsDeleted = 0 AND i.DeletedAt IS NULL AND i.ManifestId ${inScope} ORDER BY fh.ChangedAt`,
      manifestIds
    );
    const fieldHistoriesByItem = ImportExportRepository.groupByItem(fieldHistoryRows, (row): FieldHistoryEntity => ({
      Id: row.Id,
      ItemId: exportIds.idFor(row.ManifestId, row.ItemId),
      FieldKey: row.FieldKey,
      FieldDefinitionId: exportIds.idFor(row.ManifestId, row.FieldDefinitionId),
      ValueSnapshot: row.ValueSnapshot,
      ChangedAt: fromStandardFormat(row.ChangedAt),
      CreatedAt: fromStandardFormat(row.CreatedAt),
      UpdatedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }));

    const attachmentRows = yield* this.query<ChildRow & { Id: string; Filename: string; Blob: Uint8Array | null; CreatedAt: string; UpdatedAt: string }>(
      `SELECT a.Id, a.ItemId, a.ManifestId, a.Filename, a.Blob, a.CreatedAt, a.UpdatedAt FROM Attachments a INNER JOIN Items i ON i.Id = a.ItemId AND i.ManifestId = a.ManifestId WHERE a.IsDeleted = 0 AND i.IsDeleted = 0 AND i.DeletedAt IS NULL AND i.ManifestId ${inScope}`,
      manifestIds
    );
    const attachmentsByItem = ImportExportRepository.groupByItem(attachmentRows, (row): AttachmentEntity => ({
      Id: row.Id,
      ItemId: exportIds.idFor(row.ManifestId, row.ItemId),
      Filename: row.Filename,
      Blob: row.Blob ? new Uint8Array(row.Blob) : new Uint8Array(0),
      CreatedAt: fromStandardFormat(row.CreatedAt),
      UpdatedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }));

    const totpRows = yield* this.query<ChildRow & { Id: string; Name: string; SecretKey: string; Algorithm: string | null; Digits: number | null; Period: number | null; CreatedAt: string; UpdatedAt: string }>(
      `SELECT t.Id, t.ItemId, t.ManifestId, t.Name, t.SecretKey, t.Algorithm, t.Digits, t.Period, t.CreatedAt, t.UpdatedAt FROM TotpCodes t INNER JOIN Items i ON i.Id = t.ItemId AND i.ManifestId = t.ManifestId WHERE t.IsDeleted = 0 AND i.IsDeleted = 0 AND i.DeletedAt IS NULL AND i.ManifestId ${inScope}`,
      manifestIds
    );
    const totpCodesByItem = ImportExportRepository.groupByItem(totpRows, (row): TotpCodeEntity => ({
      Id: row.Id,
      ItemId: exportIds.idFor(row.ManifestId, row.ItemId),
      Name: row.Name ?? '',
      SecretKey: row.SecretKey,
      Algorithm: row.Algorithm ?? 'SHA1',
      Digits: row.Digits ?? 6,
      Period: row.Period ?? 30,
      CreatedAt: fromStandardFormat(row.CreatedAt),
      UpdatedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }));

    const passkeyRows = yield* this.query<ChildRow & { Id: string; CredentialId: Uint8Array | null; RpId: string; UserHandle: Uint8Array | null; PublicKey: string; PrivateKey: string; PrfKey: Uint8Array | null; DisplayName: string; AdditionalData: Uint8Array | null; CreatedAt: string; UpdatedAt: string }>(
      `SELECT p.Id, p.CredentialId, p.ItemId, p.ManifestId, p.RpId, p.UserHandle, p.PublicKey, p.PrivateKey, p.PrfKey, p.DisplayName, p.AdditionalData, p.CreatedAt, p.UpdatedAt FROM Passkeys p INNER JOIN Items i ON i.Id = p.ItemId AND i.ManifestId = p.ManifestId WHERE p.IsDeleted = 0 AND i.IsDeleted = 0 AND i.DeletedAt IS NULL AND i.ManifestId ${inScope}`,
      manifestIds
    );
    const passkeysByItem = ImportExportRepository.groupByItem(passkeyRows, (row): PasskeyEntity => ({
      Id: row.Id,
      CredentialId: row.CredentialId ? new Uint8Array(row.CredentialId) : null,
      ItemId: exportIds.idFor(row.ManifestId, row.ItemId),
      RpId: row.RpId,
      UserHandle: row.UserHandle ? new Uint8Array(row.UserHandle) : null,
      PublicKey: row.PublicKey,
      PrivateKey: row.PrivateKey,
      PrfKey: row.PrfKey ? new Uint8Array(row.PrfKey) : null,
      DisplayName: row.DisplayName ?? '',
      AdditionalData: row.AdditionalData ? new Uint8Array(row.AdditionalData) : null,
      CreatedAt: fromStandardFormat(row.CreatedAt),
      UpdatedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }));

    // Only the logos the exported items point at.
    const logoIds = new Set(itemRows.flatMap(row => row.LogoId ? [scopedKey(row.ManifestId, row.LogoId)] : []));
    const logoRows = yield* this.query<{ Id: string; ManifestId: string; Kind: LogoKind; Source: string; Name: string | null; FileData: Uint8Array | null; MimeType: string | null; UpdatedAt: string }>(
      `SELECT Id, ManifestId, Kind, Source, Name, FileData, MimeType, UpdatedAt FROM Logos WHERE IsDeleted = 0 AND ManifestId ${inScope}`,
      manifestIds
    );
    const logosByKey = new Map(logoRows.filter(row => logoIds.has(scopedKey(row.ManifestId, row.Id))).map((row): [string, LogoEntity] => [scopedKey(row.ManifestId, row.Id), {
      Id: exportIds.idFor(row.ManifestId, row.Id),
      Kind: row.Kind,
      Source: row.Source,
      Name: row.Name,
      FileData: row.FileData ? new Uint8Array(row.FileData) : null,
      MimeType: row.MimeType,
      FetchedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }]));

    const items = (yield* this.renderFolderIds(itemRows)).map((row): ItemEntity => {
      const key = scopedKey(row.ManifestId, row.Id);
      return {
        Id: exportIds.idFor(row.ManifestId, row.Id),
        Name: row.Name,
        ItemType: row.ItemType as ItemType,
        FolderId: exportIds.idFor(row.ManifestId, row.FolderId),
        Logo: row.LogoId ? logosByKey.get(scopedKey(row.ManifestId, row.LogoId)) ?? null : null,
        ArchivedAt: row.ArchivedAt ? fromStandardFormat(row.ArchivedAt) : null,
        IsHiddenFromAutofill: row.IsHiddenFromAutofill === 1,
        CreatedAt: fromStandardFormat(row.CreatedAt),
        UpdatedAt: fromStandardFormat(row.UpdatedAt),
        IsDeleted: false,
        FieldValues: fieldValuesByItem.get(key) ?? [],
        FieldHistories: fieldHistoriesByItem.get(key) ?? [],
        Attachments: attachmentsByItem.get(key) ?? [],
        TotpCodes: totpCodesByItem.get(key) ?? [],
        Passkeys: passkeysByItem.get(key) ?? [],
      };
    });

    const folderRows = yield* this.query<Folder & { CreatedAt: string; UpdatedAt: string }>(
      `SELECT Id, ManifestId, Name, ParentFolderId, Weight, CreatedAt, UpdatedAt FROM Folders WHERE IsDeleted = 0 AND ManifestId ${inScope}`,
      manifestIds
    );
    const folderRowsByKey = new Map(folderRows.map(row => [scopedKey(row.ManifestId, row.Id), row]));
    const personalFolderNames = folderRows.filter(row => row.ManifestId === manifestIds[0] && !row.ParentFolderId).map(row => row.Name);
    const folders = multiManifestRendering.folders(folderRows, withUniqueNames(exported, personalFolderNames)).map((folder): FolderEntity => {
      // The folder a shared manifest is presented as has no row, so no dates of its own.
      const row = folderRowsByKey.get(scopedKey(folder.ManifestId, folder.Id));
      return {
        Id: exportIds.idFor(folder.ManifestId, folder.Id),
        Name: folder.Name,
        ParentFolderId: exportIds.idFor(folder.ManifestId, folder.ParentFolderId),
        Weight: folder.Weight,
        CreatedAt: row ? fromStandardFormat(row.CreatedAt) : new Date(),
        UpdatedAt: row ? fromStandardFormat(row.UpdatedAt) : new Date(),
        IsDeleted: false,
      };
    });

    const tagRows = yield* this.query<{ Id: string; ManifestId: string; Name: string; Color: string | null; DisplayOrder: number; CreatedAt: string; UpdatedAt: string }>(
      `SELECT Id, ManifestId, Name, Color, DisplayOrder, CreatedAt, UpdatedAt FROM Tags WHERE IsDeleted = 0 AND ManifestId ${inScope}`,
      manifestIds
    );
    const tags = tagRows.map((row): TagEntity => ({
      Id: exportIds.idFor(row.ManifestId, row.Id),
      Name: row.Name,
      Color: row.Color,
      DisplayOrder: row.DisplayOrder,
      CreatedAt: fromStandardFormat(row.CreatedAt),
      UpdatedAt: fromStandardFormat(row.UpdatedAt),
      IsDeleted: false,
    }));

    const itemTagRows = yield* this.query<{ ManifestId: string; ItemId: string; TagId: string }>(`SELECT ManifestId, ItemId, TagId FROM ItemTags WHERE IsDeleted = 0 AND ManifestId ${inScope}`, manifestIds);
    const itemTags = itemTagRows.map((row): ItemTagEntity => ({ ItemId: exportIds.idFor(row.ManifestId, row.ItemId), TagId: exportIds.idFor(row.ManifestId, row.TagId), IsDeleted: false }));

    return { items, folders, tags, itemTags, fieldDefinitions };
  }

  /**
   * Group child rows by the key of their item.
   * @param rows - The rows
   * @param map - Maps a row to its entity
   * @returns The entities per item key (see {@link scopedKey})
   */
  private static groupByItem<TRow extends ChildRow, TEntity>(rows: TRow[], map: (row: TRow) => TEntity): Map<string, TEntity[]> {
    const grouped = new Map<string, TEntity[]>();
    for (const row of rows) {
      const key = scopedKey(row.ManifestId, row.ItemId);
      const list = grouped.get(key) ?? [];
      list.push(map(row));
      grouped.set(key, list);
    }
    return grouped;
  }

  /**
   * Resolve the logo an imported item gets for a source domain: the favicon the item's manifest already holds when
   * it has image data, else a row filled (or refilled) with the given bytes, else the favicon another manifest holds.
   * @param source - The Logos.Source key (the domain)
   * @param faviconBytes - The favicon bytes to store, or null when none are available
   * @returns The logo id, or null when the item gets no logo
   */
  public async resolveImportLogo(source: string, faviconBytes: Uint8Array | null): Promise<string | null> {
    const scope = await this.run(this.writeManifestId());
    const currentDateTime = this.now();

    const existing = (await this.run(this.query<{ Id: string; FileData: Uint8Array | null }>(
      'SELECT Id, FileData FROM Logos WHERE ManifestId = ? AND Kind = ? AND Source = ? AND IsDeleted = 0 LIMIT 1',
      [scope, LogoKinds.Favicon, source]
    )))[0];
    if (existing && existing.FileData && existing.FileData.length > 0) {
      return existing.Id;
    }

    if (faviconBytes && faviconBytes.length > 0) {
      return this.logoRepository.getOrCreate(scope, LogoKinds.Favicon, source, faviconBytes, currentDateTime, { mimeType: 'image/x-icon' });
    }

    return this.logoRepository.ensureInScope(scope, LogoKinds.Favicon, source, currentDateTime);
  }

  /**
   * Resolve the logo an item carried in from an AliasVault export, keeping its kind: a favicon goes through
   * {@link resolveImportLogo}, a built-in logo is recreated from its catalog key and an uploaded one from its bytes.
   * @param logo - The carried logo
   * @returns The logo id, or null when the item gets no logo
   */
  public async resolveCarriedLogo(logo: LogoEntity): Promise<string | null> {
    if (logo.Kind === LogoKinds.Favicon) {
      return this.resolveImportLogo(logo.Source, logo.FileData);
    }

    const scope = await this.run(this.writeManifestId());
    const currentDateTime = this.now();
    const options = { mimeType: logo.MimeType, name: logo.Name };

    if (logo.Kind === LogoKinds.Builtin) {
      return this.logoRepository.getOrCreate(scope, LogoKinds.Builtin, logo.Source, null, currentDateTime, options);
    }

    // An uploaded logo is keyed by the hash of its bytes, so it is stored the way an upload is rather than trusting the file's key.
    if (logo.FileData && logo.FileData.length > 0) {
      return this.logoRepository.storeUpload(scope, logo.FileData, currentDateTime, options);
    }

    return this.logoRepository.ensureInScope(scope, LogoKinds.Custom, logo.Source, currentDateTime);
  }

  /**
   * Insert an imported item with its field values and history, custom field definitions, tags, TOTP codes, passkeys
   * and attachments, keeping the timestamps the source export carried.
   * @param item - The item graph to insert
   * @param logoId - The id of the item's logo in this vault (from {@link resolveImportLogo} or {@link resolveCarriedLogo}), or null
   * @param session - What this import already wrote, shared across its items
   */
  public async insertImportedItem(item: ItemEntity, logoId: string | null, session: ImportWriteSession = createImportWriteSession()): Promise<void> {
    return this.withTransaction(() => this.run(this.insertItemGraph(item, logoId, session)));
  }

  /**
   * Write one item graph.
   * @param item - The item graph
   * @param logoId - The id of the item's logo in this vault, or null
   * @param session - What this import already wrote
   */
  private *insertItemGraph(item: ItemEntity, logoId: string | null, session: ImportWriteSession): DbOp<void> {
    const manifestId = yield* this.writeManifestId();

    yield* this.execute(
      'INSERT INTO Items (Id, Name, ItemType, LogoId, FolderId, ManifestId, ArchivedAt, IsHiddenFromAutofill, CreatedAt, UpdatedAt, IsDeleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)',
      [item.Id, item.Name, item.ItemType, logoId, item.FolderId, manifestId, item.ArchivedAt ? toStandardFormat(item.ArchivedAt) : null, item.IsHiddenFromAutofill ? 1 : 0, toStandardFormat(item.CreatedAt), toStandardFormat(item.UpdatedAt)]
    );

    // Custom field definitions come before the values and history that reference them.
    for (const definition of [...item.FieldValues, ...item.FieldHistories].map(row => row.FieldDefinition)) {
      if (definition) {
        yield* this.insertFieldDefinition(definition, manifestId, session);
      }
    }

    // Values of one multi-value field are numbered in file order.
    const valueIndexes = new Map<string, number>();
    for (const fieldValue of item.FieldValues) {
      const fieldIdentity = fieldValue.FieldDefinitionId ?? fieldValue.FieldKey ?? '';
      const valueIndex = valueIndexes.get(fieldIdentity) ?? 0;
      valueIndexes.set(fieldIdentity, valueIndex + 1);

      yield* this.execute(FieldValueQueries.INSERT, [
        fieldValue.Id,
        item.Id,
        manifestId,
        fieldValue.FieldDefinitionId,
        fieldValue.FieldKey,
        fieldValue.Value ?? '',
        fieldValue.Weight,
        valueIndex,
        toStandardFormat(fieldValue.CreatedAt),
        toStandardFormat(fieldValue.UpdatedAt),
        0,
      ]);
    }

    for (const fieldHistory of item.FieldHistories) {
      yield* this.execute(FieldHistoryQueries.INSERT, [
        fieldHistory.Id,
        item.Id,
        manifestId,
        fieldHistory.FieldDefinitionId,
        fieldHistory.FieldKey,
        fieldHistory.ValueSnapshot,
        toStandardFormat(fieldHistory.ChangedAt),
        toStandardFormat(fieldHistory.CreatedAt),
        toStandardFormat(fieldHistory.UpdatedAt),
        0,
      ]);
    }

    for (const totpCode of item.TotpCodes) {
      yield* this.execute(TotpCodeQueries.INSERT, [
        totpCode.Id,
        totpCode.Name,
        totpCode.SecretKey,
        totpCode.Algorithm,
        totpCode.Digits,
        totpCode.Period,
        item.Id,
        manifestId,
        toStandardFormat(totpCode.CreatedAt),
        toStandardFormat(totpCode.UpdatedAt),
        0,
      ]);
    }

    for (const passkey of item.Passkeys) {
      yield* this.insertPasskey(passkey, item.Id, manifestId, toStandardFormat(passkey.UpdatedAt));
    }

    for (const attachment of item.Attachments) {
      yield* this.execute(AttachmentQueries.INSERT, [
        attachment.Id,
        attachment.Filename,
        attachment.Blob,
        item.Id,
        manifestId,
        toStandardFormat(attachment.CreatedAt),
        toStandardFormat(attachment.UpdatedAt),
        0,
      ]);
    }

    for (const tag of item.Tags ?? []) {
      const tagId = yield* this.resolveImportTag(tag, manifestId, session);
      yield* this.execute(
        'INSERT OR IGNORE INTO ItemTags (ManifestId, ItemId, TagId, CreatedAt, UpdatedAt, IsDeleted) VALUES (?, ?, ?, ?, ?, 0)',
        [manifestId, item.Id, tagId, toStandardFormat(item.CreatedAt), toStandardFormat(item.UpdatedAt)]
      );
    }
  }

  /**
   * Write a passkey of an imported item.
   * @param passkey - The passkey
   * @param itemId - The item it belongs to
   * @param manifestId - The manifest of that item
   * @param updatedAt - The UpdatedAt of the row
   */
  private *insertPasskey(passkey: PasskeyEntity, itemId: string, manifestId: string, updatedAt: string): DbOp<void> {
    yield* this.execute(
      'INSERT INTO Passkeys (Id, CredentialId, ItemId, ManifestId, RpId, UserHandle, PublicKey, PrivateKey, PrfKey, DisplayName, AdditionalData, CreatedAt, UpdatedAt, IsDeleted) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)',
      [passkey.Id, passkey.CredentialId, itemId, manifestId, passkey.RpId, passkey.UserHandle, passkey.PublicKey, passkey.PrivateKey, passkey.PrfKey, passkey.DisplayName, passkey.AdditionalData, toStandardFormat(passkey.CreatedAt), updatedAt]
    );
  }

  /**
   * Read what an item holds, as far as an import compares it to complete the item.
   * @param ref - The item, named by its manifest and id
   * @returns The item's live field values, TOTP secrets, passkey count and attachment names and sizes
   */
  public *getExistingItemData(ref: ItemRef): DbOp<ExistingItemData> {
    const key = [ref.Id, ref.ManifestId];
    const fieldValues = yield* this.query<ExistingFieldValue>(
      'SELECT fv.FieldKey, fd.Label, fd.FieldType, fv.Value, fv.Weight FROM FieldValues fv LEFT JOIN FieldDefinitions fd ON fd.Id = fv.FieldDefinitionId AND fd.ManifestId = fv.ManifestId WHERE fv.ItemId = ? AND fv.ManifestId = ? AND fv.IsDeleted = 0',
      key
    );
    const totpCodes = yield* this.query<{ SecretKey: string }>('SELECT SecretKey FROM TotpCodes WHERE ItemId = ? AND ManifestId = ? AND IsDeleted = 0', key);
    const passkeys = yield* this.query<{ Total: number }>('SELECT COUNT(*) AS Total FROM Passkeys WHERE ItemId = ? AND ManifestId = ? AND IsDeleted = 0', key);
    const attachments = yield* this.query<{ Filename: string; Size: number }>('SELECT Filename, COALESCE(LENGTH(Blob), 0) AS Size FROM Attachments WHERE ItemId = ? AND ManifestId = ? AND IsDeleted = 0', key);

    return { FieldValues: fieldValues, TotpSecretKeys: totpCodes.map(code => code.SecretKey), PasskeyCount: passkeys[0]?.Total ?? 0, Attachments: attachments };
  }

  /**
   * Add the rows of an enrichment to an item the vault already holds, leaving the rows it has untouched.
   * @param ref - The item, named by its manifest and id
   * @param enrichment - The rows to add (see detectItemEnrichment)
   * @param session - What this import already wrote, shared across its items
   */
  public async insertItemEnrichment(ref: ItemRef, enrichment: ItemEnrichment, session: ImportWriteSession = createImportWriteSession()): Promise<void> {
    return this.withTransaction(() => this.run(this.insertEnrichmentRows(ref, enrichment, session)));
  }

  /**
   * Write the rows of an enrichment. They are new to the item, so they are stamped now and win a merge from an
   * earlier removal of the same field.
   * @param ref - The item
   * @param enrichment - The rows to add
   * @param session - What this import already wrote
   */
  private *insertEnrichmentRows(ref: ItemRef, enrichment: ItemEnrichment, session: ImportWriteSession): DbOp<void> {
    const { Id: itemId, ManifestId: manifestId } = ref;
    const now = this.now();

    const storedRows = yield* this.query<{ Id: string; FieldKey: string | null; FieldDefinitionId: string | null; Value: string; ValueIndex: number; IsDeleted: number }>(FieldValueQueries.GET_ALL_FOR_ITEM, [itemId, manifestId]);
    const removedRows = new Set(storedRows.filter(row => row.IsDeleted && row.FieldKey));

    // The next free position per field: after the live values of a multi-value field.
    const nextValueIndexes = new Map<string, number>();
    for (const row of storedRows.filter(stored => !stored.IsDeleted)) {
      const fieldIdentity = row.FieldDefinitionId ?? row.FieldKey ?? '';
      nextValueIndexes.set(fieldIdentity, Math.max(nextValueIndexes.get(fieldIdentity) ?? 0, row.ValueIndex + 1));
    }

    for (const fieldValue of enrichment.FieldValues) {
      if (fieldValue.FieldDefinition) {
        yield* this.insertFieldDefinition(fieldValue.FieldDefinition, manifestId, session);
      }

      const value = fieldValue.Value ?? '';
      const fieldIdentity = fieldValue.FieldDefinitionId ?? fieldValue.FieldKey ?? '';
      const valueIndex = nextValueIndexes.get(fieldIdentity) ?? 0;
      nextValueIndexes.set(fieldIdentity, valueIndex + 1);

      // A removed system field gets its row back instead of a second row; a multi-value field only for the same value.
      const isMultiValue = getSystemField(fieldValue.FieldKey ?? '')?.IsMultiValue ?? false;
      const removedRow = [...removedRows].find(row => row.FieldKey === fieldValue.FieldKey && (!isMultiValue || row.Value === value));
      if (removedRow) {
        removedRows.delete(removedRow);
        yield* this.execute(FieldValueQueries.UPDATE, [value, fieldValue.Weight, valueIndex, now, removedRow.Id, manifestId]);
        continue;
      }

      yield* this.execute(FieldValueQueries.INSERT, [fieldValue.Id, itemId, manifestId, fieldValue.FieldDefinitionId, fieldValue.FieldKey, value, fieldValue.Weight, valueIndex, toStandardFormat(fieldValue.CreatedAt), now, 0]);
    }

    for (const totpCode of enrichment.TotpCodes) {
      yield* this.execute(TotpCodeQueries.INSERT, [totpCode.Id, totpCode.Name, totpCode.SecretKey, totpCode.Algorithm, totpCode.Digits, totpCode.Period, itemId, manifestId, toStandardFormat(totpCode.CreatedAt), now, 0]);
    }

    for (const passkey of enrichment.Passkeys) {
      yield* this.insertPasskey(passkey, itemId, manifestId, now);
    }

    for (const attachment of enrichment.Attachments) {
      yield* this.execute(AttachmentQueries.INSERT, [attachment.Id, attachment.Filename, attachment.Blob, itemId, manifestId, toStandardFormat(attachment.CreatedAt), now, 0]);
    }
  }

  /**
   * Write a custom field definition, once per import.
   * @param definition - The definition
   * @param manifestId - The manifest to write into
   * @param session - What this import already wrote
   */
  private *insertFieldDefinition(definition: FieldDefinitionEntity, manifestId: string, session: ImportWriteSession): DbOp<void> {
    if (session.writtenDefinitionIds.has(definition.Id)) {
      return;
    }
    session.writtenDefinitionIds.add(definition.Id);
    yield* this.execute(FieldDefinitionQueries.INSERT, [
      definition.Id,
      manifestId,
      definition.FieldType,
      definition.Label,
      definition.IsMultiValue ? 1 : 0,
      definition.IsHidden ? 1 : 0,
      definition.EnableHistory ? 1 : 0,
      definition.Weight,
      definition.ApplicableToTypes,
      toStandardFormat(definition.CreatedAt),
      toStandardFormat(definition.UpdatedAt),
      0,
    ]);
  }

  /**
   * The tag an imported tag is written as: the vault's own tag with the same name when there is one, else a new tag.
   * @param tag - The imported tag
   * @param manifestId - The manifest to write into
   * @param session - What this import already wrote
   * @returns The tag id
   */
  private *resolveImportTag(tag: TagEntity, manifestId: string, session: ImportWriteSession): DbOp<string> {
    const known = session.tagIds.get(tag.Id);
    if (known) {
      return known;
    }

    const existing = (yield* this.query<{ Id: string }>('SELECT Id FROM Tags WHERE ManifestId = ? AND IsDeleted = 0 AND Name = ? COLLATE NOCASE LIMIT 1', [manifestId, tag.Name.trim()]))[0];
    let tagId = existing?.Id;
    if (!tagId) {
      tagId = tag.Id;
      yield* this.execute(
        'INSERT INTO Tags (Id, ManifestId, Name, Color, DisplayOrder, CreatedAt, UpdatedAt, IsDeleted) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
        [tagId, manifestId, tag.Name.trim(), tag.Color, tag.DisplayOrder, toStandardFormat(tag.CreatedAt), toStandardFormat(tag.UpdatedAt)]
      );
    }

    session.tagIds.set(tag.Id, tagId);
    return tagId;
  }

  /**
   * Empty the user's own vault: items and their parent rows become tombstones, item child rows are hard deleted. Rows
   * of shared manifests are left alone. Settings and encryption keys are kept.
   * 
   * Note: this delete does keep tombstone rows for all deleted items, which means it takes up a bit of storage permanently.
   * TODO: add a future vault_prune call to remove older tombstone rows that do not have a real chance of coming back with a 
   * vault merge by another device to save on long-term vault storage to increase storage and syncing efficiency.
   */
  public async deleteAllVaultData(): Promise<void> {
    return this.withTransaction(() => this.run(this.tombstoneAllRows()));
  }

  /**
   * Write the rows of the reset.
   */
  private *tombstoneAllRows(): DbOp<void> {
    const personalManifestId = yield* this.personalManifestId();
    if (!personalManifestId) {
      throw new Error('This client has no personal manifest recorded yet; sync once before resetting the vault.');
    }
    const now = this.now();
    for (const table of RESET_CHILD_TABLES) {
      yield* this.execute(`DELETE FROM ${table} WHERE ManifestId = ?`, [personalManifestId]);
    }
    yield* this.execute('UPDATE Items SET IsDeleted = 1, Name = NULL, LogoId = NULL, FolderId = NULL, ArchivedAt = NULL, UpdatedAt = ? WHERE ManifestId = ? AND IsDeleted = 0', [now, personalManifestId]);
    yield* this.execute('UPDATE Logos SET IsDeleted = 1, FileData = NULL, FileDataHash = NULL, UpdatedAt = ? WHERE ManifestId = ? AND IsDeleted = 0', [now, personalManifestId]);
    for (const table of RESET_TOMBSTONE_TABLES) {
      yield* this.execute(`UPDATE ${table} SET IsDeleted = 1, UpdatedAt = ? WHERE ManifestId = ? AND IsDeleted = 0`, [now, personalManifestId]);
    }
  }
}

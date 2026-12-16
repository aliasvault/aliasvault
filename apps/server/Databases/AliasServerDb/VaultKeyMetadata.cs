//-----------------------------------------------------------------------
// <copyright file="VaultKeyMetadata.cs" company="aliasvault">
// Copyright (c) aliasvault. All rights reserved.
// Licensed under the AGPLv3 license. See LICENSE.md file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

namespace AliasServerDb;

using System.Text.Json;
using System.Text.Json.Serialization;

/// <summary>
/// The per-method specific fields of a <see cref="UserUnlockMethod"/> stored in a JSON column.
/// </summary>
public sealed class VaultKeyMetadata
{
    /// <summary>
    /// Serializer settings for the column.
    /// </summary>
    private static readonly JsonSerializerOptions SerializerOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>
    /// Gets or sets the salt.
    /// </summary>
    public string? Salt { get; set; }

    /// <summary>
    /// Gets or sets the verifier used for SRP authentication.
    /// </summary>
    public string? SrpVerifier { get; set; }

    /// <summary>
    /// Gets or sets how the client derives the SRP input from the password: <c>Argon2IdHkdf</c>, or legacy <c>Argon2Id</c>.
    /// </summary>
    public string? EncryptionType { get; set; }

    /// <summary>
    /// Gets or sets the encryption settings belonging to <see cref="EncryptionType"/>.
    /// </summary>
    public string? EncryptionSettings { get; set; }

    /// <summary>
    /// Gets or sets the public key that verifies the method's login signatures: for a passkey its COSE public key.
    /// </summary>
    public byte[]? PublicKey { get; set; }

    /// <summary>
    /// Gets or sets the signature counter of the method's last verified login: for a passkey its WebAuthn sign count.
    /// </summary>
    public long? SignCount { get; set; }

    /// <summary>
    /// Gets or sets the WebAuthn relying party id a passkey was created for, which it stays bound to.
    /// </summary>
    public string? RelyingPartyId { get; set; }

    /// <summary>
    /// Gets or sets the additional fields that are not defined as explicit properties.
    /// </summary>
    [JsonExtensionData]
    public Dictionary<string, JsonElement>? AdditionalFields { get; set; }

    /// <summary>
    /// Parses the JSON column value.
    /// </summary>
    /// <param name="json">The raw column value.</param>
    /// <returns>The parsed metadata.</returns>
    public static VaultKeyMetadata Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return new VaultKeyMetadata();
        }

        return JsonSerializer.Deserialize<VaultKeyMetadata>(json, SerializerOptions) ?? new VaultKeyMetadata();
    }

    /// <summary>
    /// Serializes this metadata for storage in the column.
    /// </summary>
    /// <returns>The JSON document to store.</returns>
    public string ToJson() => JsonSerializer.Serialize(this, SerializerOptions);

    /// <summary>
    /// Helper method to return the SRP credentials and KDF parameters.
    /// </summary>
    /// <returns>The credentials, without the unlock method id which only the caller that loaded the row knows.</returns>
    public UserSrpCredentials RequireSrpCredentials()
    {
        if (Salt is null || SrpVerifier is null || EncryptionType is null || EncryptionSettings is null)
        {
            throw new InvalidOperationException("Vault key metadata is missing SRP credentials.");
        }

        return new UserSrpCredentials(Salt, SrpVerifier, EncryptionType, EncryptionSettings);
    }
}

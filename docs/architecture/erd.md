# AAC database relationships

Target MVP model. Every table uses a UUID primary key. Timestamps are timezone-aware.
The diagram is split so the identity and catalog relationships can be read independently.

## Identities, delegation, and synchronization

```mermaid
erDiagram
    User ||--o| UserProfile : identifies
    User ||--o| UserPreference : configures
    User ||--o{ UserRole : holds
    UserRole ||--o{ CareGrant : subject_assignment
    UserRole ||--o{ CareGrant : delegate_assignment
    User ||--o{ CommunicationBoard : owns
    User ||--o{ Phrase : saves
    User ||--o{ Favorite : selects
    User ||--o{ MutationReceipt : acts
    User ||--o{ MutationReceipt : owns_target
```

A grant has exactly one AAC subject and one distinct caregiver or therapist.
Its two composite foreign keys refer to role assignments for those accounts.
Role disabling must revoke related open grants in the same transaction.
An accepted live grant authorizes the intersection of its level and the subject policy.
The receipt indexes an actor's operation UUID across all subjects. It records a target UUID
without a foreign key to that target so deleting the target cannot invalidate replay detection.

## Boards and catalog

```mermaid
erDiagram
    CommunicationBoard ||--o{ BoardItem : positions
    VocabularyEntry ||--o{ BoardItem : supplies
    User |o--o{ Category : owns
    User |o--o{ VocabularyEntry : owns
    User |o--o{ Pictogram : owns
    Category ||--o{ CategoryTranslation : names
    Category ||--o{ CategoryEntry : groups
    VocabularyEntry ||--o{ CategoryEntry : joins
    VocabularyEntry ||--o{ VocabularyTranslation : localizes
    Pictogram |o--o{ VocabularyEntry : illustrates
    Pictogram ||--o{ PictogramTranslation : describes
    Phrase |o--o{ Favorite : targets
    Pictogram |o--o{ Favorite : targets
```

A favorite targets exactly one phrase or one pictogram. Vocabulary entries can be
text-only and can appear in multiple categories and boards. Each translation has a
unique parent and locale. A draft entry can be created before its translations.
The future catalog service must require a usable label before allowing publication
or inclusion in a downloaded pack.

## Reviewed initial migration design

- Use a new empty schema. Apply tables, indexes, foreign keys, then SQL-only constraints
  and triggers together in one PostgreSQL transaction. Roll back the transaction on error.
- Keep a unique board/row/column constraint, deferrable on request for swaps. A composite
  foreign key from an item to the board ID and dimensions copies resized dimensions with
  ON UPDATE CASCADE. A local check requires zero-based coordinates inside those bounds.
  This makes a shrink over an occupied slot fail even during concurrent edits.
- Require public-or-same-owner references for board tiles, category memberships, symbols,
  and favorites. Make catalog ownership immutable. Restrict deletion of in-use vocabulary
  and pictograms; cascade the parent-owned translations and membership rows.
- Use a partial unique index for a single unrevoked grant per pair. Enforce allowed roles,
  distinct accounts and valid lifecycle timestamps. Use ordinary unique constraints for
  translation locales, actor/operation receipts and duplicate favorites.
- Index subject/delegate lookups, board and phrase lists per owner, locale/label lookups,
  reverse catalog associations and receipt expiry. Add specialized search indexes after
  measuring native-language queries on representative data.
- A real deployment will need backup/restore rehearsal and a migration ledger check.
  Review SQL in version control and correct a deployed migration through a forward change.
  Never drop a populated database to undo a failed rollout.

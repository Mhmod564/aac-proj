BEGIN;
-- Content, review state and target live in one transaction. Legacy pictograms need no asset row.
CREATE TABLE pictogram_assets (
  pictogram_id uuid PRIMARY KEY REFERENCES pictograms(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  entry_id uuid NOT NULL UNIQUE REFERENCES vocabulary_entries(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 57 AND 524288),
  sha256 varchar(64) NOT NULL CHECK (sha256 = encode(sha256(content), 'hex')),
  approved_at timestamptz(3)
);
ALTER TABLE pictogram_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY released_asset ON pictogram_assets FOR SELECT USING (
  approved_at IS NOT NULL AND EXISTS (
    SELECT 1 FROM vocabulary_entries e WHERE e.id = pictogram_assets.entry_id
    AND e.pictogram_id = pictogram_assets.pictogram_id AND e.owner_id IS NULL AND e.published
    AND EXISTS (SELECT 1 FROM vocabulary_translations t WHERE t.entry_id = e.id)
  )
);
COMMIT;

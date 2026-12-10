BEGIN;
CREATE TYPE "VocabularyKind" AS ENUM ('CORE','FRINGE');
ALTER TABLE vocabulary_entries ADD COLUMN kind "VocabularyKind" NOT NULL DEFAULT 'FRINGE',
  ADD COLUMN published boolean NOT NULL DEFAULT false, ADD CHECK (NOT published OR owner_id IS NULL);
ALTER TABLE categories ADD COLUMN published boolean NOT NULL DEFAULT false,
  ADD CHECK (NOT published OR owner_id IS NULL),
  ADD COLUMN parent_id uuid REFERENCES categories(id) ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX categories_parent_id_idx ON categories(parent_id);
CREATE INDEX vocabulary_entries_owner_id_kind_id_idx ON vocabulary_entries(owner_id,kind,id);

-- Parents must already exist. A fixed parent also makes concurrent cycles impossible.
CREATE FUNCTION check_category_parent() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_owner uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    RAISE EXCEPTION 'Category parent is fixed' USING ERRCODE='23514';
  END IF;
  IF NEW.parent_id IS NOT NULL THEN
    SELECT owner_id INTO STRICT parent_owner FROM categories WHERE id=NEW.parent_id FOR KEY SHARE;
    IF NEW.parent_id = NEW.id OR (parent_owner IS NOT NULL AND parent_owner IS DISTINCT FROM NEW.owner_id) THEN
      RAISE EXCEPTION 'Incompatible category parent' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER category_parent BEFORE INSERT OR UPDATE OF parent_id ON categories
  FOR EACH ROW EXECUTE FUNCTION check_category_parent();

ALTER TABLE favorites ADD COLUMN entry_id uuid REFERENCES vocabulary_entries(id) ON DELETE CASCADE ON UPDATE RESTRICT,
  ADD COLUMN position integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  DROP CONSTRAINT one_favorite_target,
  ADD CONSTRAINT one_favorite_target CHECK (num_nonnulls(phrase_id,pictogram_id,entry_id)=1),
  ADD CONSTRAINT favorites_owner_id_entry_id_key UNIQUE(owner_id,entry_id);
CREATE INDEX favorites_entry_id_idx ON favorites(entry_id);
CREATE INDEX favorites_owner_id_position_id_idx ON favorites(owner_id,position,id);
CREATE FUNCTION check_favorite_entry() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE supplier uuid;
BEGIN
  SELECT owner_id INTO STRICT supplier FROM vocabulary_entries WHERE id=NEW.entry_id FOR KEY SHARE;
  IF supplier IS NOT NULL AND supplier IS DISTINCT FROM NEW.owner_id THEN
    RAISE EXCEPTION 'Incompatible vocabulary owner' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER favorite_entry BEFORE INSERT OR UPDATE ON favorites FOR EACH ROW
  WHEN (NEW.entry_id IS NOT NULL) EXECUTE FUNCTION check_favorite_entry();

-- Only the previously curated Phase 3 seed is published during upgrade.
UPDATE categories SET published=true WHERE owner_id IS NULL AND id='8cfd7647-54fe-4797-aabc-719100d43f21';
UPDATE vocabulary_entries SET published=true, kind='CORE' WHERE owner_id IS NULL AND id IN
  ('a6b94808-c38d-4658-be37-aca057f4a581','434a530c-fecf-4882-a8bf-63703c5af28d','86851e39-7311-4b73-b770-4a8f1a240602');
COMMIT;

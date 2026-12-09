BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Locale" AS ENUM ('ar', 'he', 'en');

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('AAC_USER', 'CAREGIVER', 'THERAPIST', 'ADMIN');

-- CreateEnum
CREATE TYPE "GrantLevel" AS ENUM ('VIEW', 'EDIT');

-- CreateEnum
CREATE TYPE "Direction" AS ENUM ('LTR', 'RTL');

-- CreateEnum
CREATE TYPE "Theme" AS ENUM ('SYSTEM', 'LIGHT', 'DARK');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_preferences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "ui_locale" "Locale" NOT NULL,
    "speech_locale" "Locale" NOT NULL,
    "theme" "Theme" NOT NULL DEFAULT 'SYSTEM',
    "high_contrast" BOOLEAN NOT NULL DEFAULT false,
    "text_scale" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "symbol_scale" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "speech_rate" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "speech_pitch" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "speech_volume" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subject_id" UUID NOT NULL,
    "subject_role" "Role" NOT NULL DEFAULT 'AAC_USER',
    "delegate_id" UUID NOT NULL,
    "delegate_role" "Role" NOT NULL,
    "level" "GrantLevel" NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "care_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_boards" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "locale" "Locale" NOT NULL,
    "direction" "Direction" NOT NULL,
    "rows" SMALLINT NOT NULL,
    "columns" SMALLINT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communication_boards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "board_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "board_id" UUID NOT NULL,
    "board_rows" SMALLINT NOT NULL,
    "board_columns" SMALLINT NOT NULL,
    "row" SMALLINT NOT NULL,
    "column" SMALLINT NOT NULL,
    "entry_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_translations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "category_id" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "category_id" UUID NOT NULL,
    "entry_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vocabulary_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID,
    "pictogram_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vocabulary_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vocabulary_translations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entry_id" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "spoken_text" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vocabulary_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pictograms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID,
    "source" VARCHAR(80) NOT NULL,
    "external_id" TEXT,
    "asset_key" TEXT NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "creator" TEXT NOT NULL,
    "rights_holder" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "source_url" TEXT,
    "modification_note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pictograms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pictogram_translations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "pictogram_id" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "label" VARCHAR(160) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pictogram_translations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "phrases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "text" TEXT NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "phrases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "favorites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "owner_id" UUID NOT NULL,
    "phrase_id" UUID,
    "pictogram_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favorites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mutation_receipts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "request_digest" VARCHAR(64) NOT NULL,
    "result_revision" INTEGER,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mutation_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_profiles_user_id_key" ON "user_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_preferences_user_id_key" ON "user_preferences"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_id_role_key" ON "user_roles"("user_id", "role");

-- CreateIndex
CREATE INDEX "care_grants_delegate_id_subject_id_idx" ON "care_grants"("delegate_id", "subject_id");

-- CreateIndex
CREATE INDEX "care_grants_subject_id_idx" ON "care_grants"("subject_id");

-- CreateIndex
CREATE INDEX "communication_boards_owner_id_updated_at_id_idx" ON "communication_boards"("owner_id", "updated_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "communication_boards_id_rows_columns_key" ON "communication_boards"("id", "rows", "columns");

-- CreateIndex
CREATE INDEX "board_items_entry_id_idx" ON "board_items"("entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_item_slot" ON "board_items"("board_id", "row", "column");

-- CreateIndex
CREATE INDEX "categories_owner_id_idx" ON "categories"("owner_id");

-- CreateIndex
CREATE INDEX "category_translations_locale_label_idx" ON "category_translations"("locale", "label");

-- CreateIndex
CREATE UNIQUE INDEX "category_translations_category_id_locale_key" ON "category_translations"("category_id", "locale");

-- CreateIndex
CREATE INDEX "category_entries_entry_id_idx" ON "category_entries"("entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "category_entries_category_id_entry_id_key" ON "category_entries"("category_id", "entry_id");

-- CreateIndex
CREATE INDEX "vocabulary_entries_owner_id_idx" ON "vocabulary_entries"("owner_id");

-- CreateIndex
CREATE INDEX "vocabulary_entries_pictogram_id_idx" ON "vocabulary_entries"("pictogram_id");

-- CreateIndex
CREATE INDEX "vocabulary_translations_locale_label_idx" ON "vocabulary_translations"("locale", "label");

-- CreateIndex
CREATE UNIQUE INDEX "vocabulary_translations_entry_id_locale_key" ON "vocabulary_translations"("entry_id", "locale");

-- CreateIndex
CREATE INDEX "pictograms_owner_id_idx" ON "pictograms"("owner_id");

-- CreateIndex
CREATE INDEX "pictogram_translations_locale_label_idx" ON "pictogram_translations"("locale", "label");

-- CreateIndex
CREATE UNIQUE INDEX "pictogram_translations_pictogram_id_locale_key" ON "pictogram_translations"("pictogram_id", "locale");

-- CreateIndex
CREATE INDEX "phrases_owner_id_updated_at_id_idx" ON "phrases"("owner_id", "updated_at", "id");

-- CreateIndex
CREATE INDEX "favorites_phrase_id_idx" ON "favorites"("phrase_id");

-- CreateIndex
CREATE INDEX "favorites_pictogram_id_idx" ON "favorites"("pictogram_id");

-- CreateIndex
CREATE UNIQUE INDEX "favorites_owner_id_phrase_id_key" ON "favorites"("owner_id", "phrase_id");

-- CreateIndex
CREATE UNIQUE INDEX "favorites_owner_id_pictogram_id_key" ON "favorites"("owner_id", "pictogram_id");

-- CreateIndex
CREATE INDEX "mutation_receipts_expires_at_idx" ON "mutation_receipts"("expires_at");

-- CreateIndex
CREATE INDEX "mutation_receipts_subject_id_idx" ON "mutation_receipts"("subject_id");

-- CreateIndex
CREATE UNIQUE INDEX "mutation_receipts_actor_id_operation_id_key" ON "mutation_receipts"("actor_id", "operation_id");

-- AddForeignKey
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "user_preferences" ADD CONSTRAINT "user_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "care_grants" ADD CONSTRAINT "care_grants_subject_id_subject_role_fkey" FOREIGN KEY ("subject_id", "subject_role") REFERENCES "user_roles"("user_id", "role") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "care_grants" ADD CONSTRAINT "care_grants_delegate_id_delegate_role_fkey" FOREIGN KEY ("delegate_id", "delegate_role") REFERENCES "user_roles"("user_id", "role") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "communication_boards" ADD CONSTRAINT "communication_boards_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_board_id_board_rows_board_columns_fkey" FOREIGN KEY ("board_id", "board_rows", "board_columns") REFERENCES "communication_boards"("id", "rows", "columns") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_items" ADD CONSTRAINT "board_items_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "vocabulary_entries"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "category_translations" ADD CONSTRAINT "category_translations_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "category_entries" ADD CONSTRAINT "category_entries_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "category_entries" ADD CONSTRAINT "category_entries_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "vocabulary_entries"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vocabulary_entries" ADD CONSTRAINT "vocabulary_entries_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vocabulary_entries" ADD CONSTRAINT "vocabulary_entries_pictogram_id_fkey" FOREIGN KEY ("pictogram_id") REFERENCES "pictograms"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "vocabulary_translations" ADD CONSTRAINT "vocabulary_translations_entry_id_fkey" FOREIGN KEY ("entry_id") REFERENCES "vocabulary_entries"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pictograms" ADD CONSTRAINT "pictograms_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "pictogram_translations" ADD CONSTRAINT "pictogram_translations_pictogram_id_fkey" FOREIGN KEY ("pictogram_id") REFERENCES "pictograms"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "phrases" ADD CONSTRAINT "phrases_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_phrase_id_fkey" FOREIGN KEY ("phrase_id") REFERENCES "phrases"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "favorites" ADD CONSTRAINT "favorites_pictogram_id_fkey" FOREIGN KEY ("pictogram_id") REFERENCES "pictograms"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "mutation_receipts" ADD CONSTRAINT "mutation_receipts_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "mutation_receipts" ADD CONSTRAINT "mutation_receipts_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE RESTRICT;

-- PostgreSQL invariants beyond the Prisma model.
ALTER TABLE communication_boards ADD CONSTRAINT board_shape
    CHECK (rows > 0 AND columns > 0 AND revision > 0 AND btrim(title) <> '');
ALTER TABLE board_items ADD CONSTRAINT tile_inside_board
    CHECK (row >= 0 AND row < board_rows AND "column" >= 0 AND "column" < board_columns);
ALTER TABLE board_items ADD CONSTRAINT board_item_slot
    UNIQUE USING INDEX board_item_slot DEFERRABLE INITIALLY IMMEDIATE;

ALTER TABLE user_profiles ADD CHECK (btrim(display_name) <> '');
ALTER TABLE user_preferences ADD CONSTRAINT preference_ranges CHECK (
    text_scale BETWEEN 0.5 AND 4 AND symbol_scale BETWEEN 0.5 AND 4
    AND speech_rate BETWEEN 0.1 AND 10 AND speech_pitch BETWEEN 0 AND 2
    AND speech_volume BETWEEN 0 AND 1 AND revision > 0
);
ALTER TABLE phrases ADD CHECK (btrim(text) <> '' AND revision > 0);
ALTER TABLE vocabulary_translations ADD CHECK (btrim(label) <> '' AND btrim(spoken_text) <> '');
ALTER TABLE pictogram_translations ADD CHECK (btrim(label) <> '');
ALTER TABLE category_translations ADD CHECK (btrim(label) <> '');
ALTER TABLE pictograms ADD CONSTRAINT pictogram_provenance CHECK (
    sha256 ~ '^[0-9a-f]{64}$' AND btrim(asset_key) <> '' AND btrim(source) <> ''
    AND btrim(license) <> '' AND btrim(rights_holder) <> '' AND btrim(creator) <> ''
    AND (external_id IS NULL OR (btrim(external_id) <> '' AND coalesce(btrim(source_url), '') <> ''))
);
CREATE UNIQUE INDEX public_provider_identity ON pictograms(source, external_id)
    WHERE owner_id IS NULL AND external_id IS NOT NULL;
CREATE UNIQUE INDEX private_provider_identity ON pictograms(owner_id, source, external_id)
    WHERE owner_id IS NOT NULL AND external_id IS NOT NULL;
ALTER TABLE favorites ADD CONSTRAINT one_favorite_target CHECK (num_nonnulls(phrase_id, pictogram_id) = 1);
ALTER TABLE mutation_receipts ADD CHECK (
    request_digest ~ '^[0-9a-f]{64}$' AND expires_at > created_at AND result_revision > 0
);
ALTER TABLE care_grants ADD CONSTRAINT eligible_grant CHECK (
    subject_id <> delegate_id AND subject_role = 'AAC_USER'
    AND delegate_role IN ('CAREGIVER', 'THERAPIST')
    AND (expires_at IS NULL OR expires_at > created_at)
    AND (accepted_at IS NULL OR (accepted_at >= created_at AND (expires_at IS NULL OR accepted_at < expires_at)))
    AND (revoked_at IS NULL OR (revoked_at >= created_at AND (accepted_at IS NULL OR revoked_at >= accepted_at)))
);
CREATE UNIQUE INDEX unrevoked_grant ON care_grants(subject_id, delegate_id) WHERE revoked_at IS NULL;

-- Check and lock the exact parents also used by the foreign keys. In particular, a
-- missing row must never be confused with a public parent (NULL owner).
CREATE FUNCTION check_reference_owner() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    consumer uuid;
    supplier uuid;
BEGIN
    CASE TG_TABLE_NAME
        WHEN 'board_items' THEN
            SELECT owner_id INTO STRICT consumer FROM communication_boards WHERE id = NEW.board_id FOR KEY SHARE;
            SELECT owner_id INTO STRICT supplier FROM vocabulary_entries WHERE id = NEW.entry_id FOR KEY SHARE;
        WHEN 'category_entries' THEN
            SELECT owner_id INTO STRICT consumer FROM categories WHERE id = NEW.category_id FOR KEY SHARE;
            SELECT owner_id INTO STRICT supplier FROM vocabulary_entries WHERE id = NEW.entry_id FOR KEY SHARE;
        WHEN 'vocabulary_entries' THEN
            IF NEW.pictogram_id IS NULL THEN RETURN NEW; END IF;
            consumer := NEW.owner_id;
            SELECT owner_id INTO STRICT supplier FROM pictograms WHERE id = NEW.pictogram_id FOR KEY SHARE;
        WHEN 'favorites' THEN
            consumer := NEW.owner_id;
            IF NEW.phrase_id IS NOT NULL THEN
                SELECT owner_id INTO STRICT supplier FROM phrases WHERE id = NEW.phrase_id FOR KEY SHARE;
            ELSIF NEW.pictogram_id IS NOT NULL THEN
                SELECT owner_id INTO STRICT supplier FROM pictograms WHERE id = NEW.pictogram_id FOR KEY SHARE;
            END IF;
    END CASE;
    IF supplier IS NOT NULL AND supplier IS DISTINCT FROM consumer THEN
        RAISE EXCEPTION 'Referenced resource has a different owner' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
EXCEPTION WHEN no_data_found THEN
    RAISE EXCEPTION 'Referenced resource is unavailable' USING ERRCODE = '23503';
END;
$$;

CREATE TRIGGER check_tile_owner BEFORE INSERT OR UPDATE ON board_items
    FOR EACH ROW EXECUTE FUNCTION check_reference_owner();
CREATE TRIGGER check_membership_owner BEFORE INSERT OR UPDATE ON category_entries
    FOR EACH ROW EXECUTE FUNCTION check_reference_owner();
CREATE TRIGGER check_image_owner BEFORE INSERT OR UPDATE ON vocabulary_entries
    FOR EACH ROW EXECUTE FUNCTION check_reference_owner();
CREATE TRIGGER check_favorite_owner BEFORE INSERT OR UPDATE ON favorites
    FOR EACH ROW EXECUTE FUNCTION check_reference_owner();

CREATE FUNCTION preserve_resource_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
        RAISE EXCEPTION 'Resource ownership is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION check_grant_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF ROW(NEW.subject_id, NEW.subject_role, NEW.delegate_id, NEW.delegate_role, NEW.level, NEW.expires_at)
           IS DISTINCT FROM ROW(OLD.subject_id, OLD.subject_role, OLD.delegate_id, OLD.delegate_role, OLD.level, OLD.expires_at)
           OR (OLD.accepted_at IS NOT NULL AND OLD.accepted_at IS DISTINCT FROM NEW.accepted_at)
           OR (OLD.revoked_at IS NOT NULL AND ROW(OLD.revoked_at, OLD.accepted_at) IS DISTINCT FROM ROW(NEW.revoked_at, NEW.accepted_at)) THEN
            RAISE EXCEPTION 'Changed grant terms require a new invitation' USING ERRCODE = '23514';
        END IF;
    END IF;
    IF NEW.revoked_at IS NULL THEN
        PERFORM 1 FROM user_roles WHERE user_id = NEW.subject_id AND role = NEW.subject_role
            AND disabled_at IS NULL FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Inactive subject assignment' USING ERRCODE = '23514'; END IF;
        PERFORM 1 FROM user_roles WHERE user_id = NEW.delegate_id AND role = NEW.delegate_role
            AND disabled_at IS NULL FOR SHARE;
        IF NOT FOUND THEN RAISE EXCEPTION 'Inactive delegate assignment' USING ERRCODE = '23514'; END IF;
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER grant_transition BEFORE INSERT OR UPDATE ON care_grants
    FOR EACH ROW EXECUTE FUNCTION check_grant_transition();

CREATE FUNCTION revoke_disabled_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE care_grants SET revoked_at = clock_timestamp()
    WHERE revoked_at IS NULL AND ((subject_id = NEW.user_id AND subject_role = NEW.role)
        OR (delegate_id = NEW.user_id AND delegate_role = NEW.role));
    RETURN NEW;
END;
$$;
CREATE TRIGGER disable_assignment AFTER UPDATE OF disabled_at ON user_roles
    FOR EACH ROW WHEN (OLD.disabled_at IS NULL AND NEW.disabled_at IS NOT NULL)
    EXECUTE FUNCTION revoke_disabled_assignment();

CREATE FUNCTION touch_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.id IS DISTINCT FROM OLD.id OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'Row identity and creation time are immutable' USING ERRCODE = '23514';
    END IF;
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER preserve_owner BEFORE UPDATE OF owner_id ON communication_boards
    FOR EACH ROW EXECUTE FUNCTION preserve_resource_owner();
CREATE TRIGGER preserve_owner BEFORE UPDATE OF owner_id ON categories
    FOR EACH ROW EXECUTE FUNCTION preserve_resource_owner();
CREATE TRIGGER preserve_owner BEFORE UPDATE OF owner_id ON pictograms
    FOR EACH ROW EXECUTE FUNCTION preserve_resource_owner();
CREATE TRIGGER preserve_owner BEFORE UPDATE OF owner_id ON vocabulary_entries
    FOR EACH ROW EXECUTE FUNCTION preserve_resource_owner();
CREATE TRIGGER preserve_owner BEFORE UPDATE OF owner_id ON phrases
    FOR EACH ROW EXECUTE FUNCTION preserve_resource_owner();
CREATE TRIGGER preserve_owner BEFORE UPDATE OF owner_id ON favorites
    FOR EACH ROW EXECUTE FUNCTION preserve_resource_owner();

CREATE TRIGGER touch_row BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON user_profiles FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON user_preferences FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON user_roles FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON care_grants FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON communication_boards FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON board_items FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON category_translations FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON category_entries FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON vocabulary_entries FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON vocabulary_translations FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON pictograms FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON pictogram_translations FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON phrases FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON favorites FOR EACH ROW EXECUTE FUNCTION touch_row();
CREATE TRIGGER touch_row BEFORE UPDATE ON mutation_receipts FOR EACH ROW EXECUTE FUNCTION touch_row();

COMMIT;

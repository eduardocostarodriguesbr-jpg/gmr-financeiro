CREATE TABLE members (
 id TEXT PRIMARY KEY COLLATE NOCASE CHECK(length(id) BETWEEN 1 AND 4),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 version INTEGER NOT NULL DEFAULT 0 CONSTRAINT member_version CHECK(version>=0),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL
);
CREATE TABLE member_imports(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id),request_hash TEXT NOT NULL,result_json TEXT NOT NULL,created_at TEXT NOT NULL);
ALTER TABLE operations ADD COLUMN member_id TEXT REFERENCES members(id);
ALTER TABLE operations ADD COLUMN member_name TEXT;
CREATE INDEX operations_member ON operations(member_id);
CREATE TRIGGER members_no_delete BEFORE DELETE ON members BEGIN SELECT RAISE(ABORT,'NO_PHYSICAL_DELETE'); END;
CREATE TRIGGER members_id_immutable BEFORE UPDATE OF id ON members WHEN NEW.id<>OLD.id BEGIN SELECT RAISE(ABORT,'MEMBER_ID_IMMUTABLE'); END;
CREATE TRIGGER member_imports_immutable_update BEFORE UPDATE ON member_imports BEGIN SELECT RAISE(ABORT,'IMMUTABLE_MEMBER_IMPORT'); END;
CREATE TRIGGER member_imports_immutable_delete BEFORE DELETE ON member_imports BEGIN SELECT RAISE(ABORT,'NO_PHYSICAL_DELETE'); END;
-- Existing rows retain their original number and description; no member association is guessed.
CREATE TRIGGER worship_member_guard BEFORE INSERT ON operations
WHEN NEW.member_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM members m WHERE m.id=NEW.member_id AND m.id=NEW.member_number AND m.name=NEW.member_name AND m.active=1)
BEGIN SELECT RAISE(ABORT,'BATCH_MEMBER_CHANGED'); END;
UPDATE profiles SET permissions=json_insert(permissions,'$[#]','members.view','$[#]','members.manage') WHERE id<>'system-pending' AND EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='users.manage') AND EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='profiles.manage');

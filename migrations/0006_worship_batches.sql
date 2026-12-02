CREATE TABLE worship_batches (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id),
 session_version INTEGER NOT NULL,
 request_hash TEXT NOT NULL,
 result_json TEXT NOT NULL,
 created_at TEXT NOT NULL
);
ALTER TABLE operations ADD COLUMN member_number TEXT CHECK(member_number IS NULL OR length(member_number)<=4);
ALTER TABLE operations ADD COLUMN contribution_details TEXT;
ALTER TABLE operations ADD COLUMN source_batch_id TEXT REFERENCES worship_batches(id);
CREATE INDEX operations_worship_batch ON operations(source_batch_id);
CREATE TRIGGER worship_batches_immutable_update BEFORE UPDATE ON worship_batches BEGIN SELECT RAISE(ABORT,'IMMUTABLE_BATCH'); END;
CREATE TRIGGER worship_batches_immutable_delete BEFORE DELETE ON worship_batches BEGIN SELECT RAISE(ABORT,'NO_PHYSICAL_DELETE'); END;
CREATE TRIGGER worship_batch_access BEFORE INSERT ON worship_batches
WHEN NOT EXISTS(SELECT 1 FROM users u LEFT JOIN profiles p ON p.id=u.profile_id WHERE u.id=NEW.user_id AND u.active=1 AND u.approval_state='approved' AND u.must_change=0 AND u.session_version=NEW.session_version AND (u.is_master=1 OR (p.active=1 AND EXISTS(SELECT 1 FROM json_each(p.permissions) WHERE value='movements.create'))))
BEGIN SELECT RAISE(ABORT,'BATCH_ACCESS_CHANGED'); END;
CREATE TRIGGER worship_operation_guard BEFORE INSERT ON operations
WHEN NEW.source_batch_id IS NOT NULL AND (
 NEW.type<>'income' OR NEW.status<>'effective' OR NEW.amount_cents<=0
 OR NOT EXISTS(SELECT 1 FROM financial_accounts a WHERE a.id=NEW.account_id AND a.active=1 AND ((NEW.payment_method='pix' AND a.type='bank') OR (NEW.payment_method='cash' AND a.type='cash')))
 OR NOT EXISTS(SELECT 1 FROM boxes b WHERE b.id=NEW.box_id AND b.active=1)
 OR NOT EXISTS(SELECT 1 FROM categories c WHERE c.id=NEW.category_id AND c.active=1 AND c.movement_type IN ('income','both') AND (c.all_boxes=1 OR EXISTS(SELECT 1 FROM category_boxes cb WHERE cb.category_id=c.id AND cb.box_id=NEW.box_id)))
 OR (NEW.subcategory_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM subcategories s WHERE s.id=NEW.subcategory_id AND s.category_id=NEW.category_id AND s.active=1))
 OR NOT EXISTS(SELECT 1 FROM worship_batches wb JOIN users u ON u.id=wb.user_id WHERE wb.id=NEW.source_batch_id AND (u.is_master=1 OR u.box_scope IS NULL OR EXISTS(SELECT 1 FROM json_each(u.box_scope) WHERE value=NEW.box_id)))
) BEGIN SELECT RAISE(ABORT,'BATCH_RULE_CHANGED'); END;

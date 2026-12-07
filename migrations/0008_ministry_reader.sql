-- Additive migration: existing permissions and financial records are preserved.
ALTER TABLE boxes ADD COLUMN is_general INTEGER NOT NULL DEFAULT 0 CHECK(is_general IN (0,1));
UPDATE boxes SET is_general=1 WHERE lower(trim(name)) IN ('administração geral','caixa da igreja','caixa geral');
INSERT INTO profiles(id,name,description,permissions,created_at)
SELECT 'system-ministry-reader',
CASE WHEN EXISTS(SELECT 1 FROM profiles WHERE name='Membro de Ministério' COLLATE NOCASE) THEN 'Membro de Ministério (consulta restrita)' ELSE 'Membro de Ministério' END,
'Consulta e exportação exclusivamente dos ministérios vinculados; sem acesso ao caixa geral.',
'["dashboard.view","movements.view","boxes.view","categories.view"]',strftime('%Y-%m-%dT%H:%M:%fZ','now');

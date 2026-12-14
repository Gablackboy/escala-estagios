CREATE TABLE slot_teams(slot TEXT PRIMARY KEY, team TEXT NOT NULL);
--> statement-breakpoint
ALTER TABLE people ADD COLUMN masked_cpf TEXT;
--> statement-breakpoint
CREATE TRIGGER compatible_team_insert BEFORE INSERT ON slot_teams WHEN NEW.team<>'' AND EXISTS(SELECT 1 FROM assignments a JOIN people p ON p.id=a.person WHERE a.slot=NEW.slot AND p.platoon<>NEW.team) BEGIN SELECT RAISE(ABORT,'INCOMPATIBLE_TEAM'); END;
--> statement-breakpoint
CREATE TRIGGER compatible_assignment_insert BEFORE INSERT ON assignments WHEN EXISTS(SELECT 1 FROM slot_teams t JOIN people p ON p.id=NEW.person WHERE t.slot=NEW.slot AND t.team<>'' AND t.team<>p.platoon) BEGIN SELECT RAISE(ABORT,'INCOMPATIBLE_TEAM'); END;
--> statement-breakpoint
CREATE TRIGGER compatible_assignment_update BEFORE UPDATE OF person ON assignments WHEN EXISTS(SELECT 1 FROM slot_teams t JOIN people p ON p.id=NEW.person WHERE t.slot=NEW.slot AND t.team<>'' AND t.team<>p.platoon) BEGIN SELECT RAISE(ABORT,'INCOMPATIBLE_TEAM'); END;

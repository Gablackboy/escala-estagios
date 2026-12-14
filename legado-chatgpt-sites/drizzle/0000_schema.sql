CREATE TABLE access (email TEXT PRIMARY KEY, platoon TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE people (id TEXT PRIMARY KEY, platoon TEXT NOT NULL, num TEXT NOT NULL, name TEXT NOT NULL, alias TEXT NOT NULL, cpf TEXT NOT NULL UNIQUE, rg TEXT NOT NULL, UNIQUE(platoon,num));
--> statement-breakpoint
CREATE TABLE assignments (slot TEXT PRIMARY KEY, person TEXT NOT NULL REFERENCES people(id), day TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE duration(day TEXT PRIMARY KEY, hours INTEGER NOT NULL);

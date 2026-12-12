CREATE TABLE study_subjects(
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    body TEXT NOT NULL
);
PRAGMA user_version=3;

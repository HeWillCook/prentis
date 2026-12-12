CREATE TABLE subject_folders(
    subject TEXT PRIMARY KEY REFERENCES study_subjects(id) ON DELETE CASCADE,
    root TEXT NOT NULL UNIQUE,
    device INTEGER NOT NULL,
    inode INTEGER NOT NULL,
    manifest TEXT NOT NULL DEFAULT '{}'
);
PRAGMA user_version=5;

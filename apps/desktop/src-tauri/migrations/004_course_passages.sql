CREATE TABLE course_passages (
    subject TEXT NOT NULL REFERENCES study_subjects(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    source TEXT NOT NULL,
    position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 99999),
    label TEXT NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY(subject, source, position)
) WITHOUT ROWID;
PRAGMA user_version=4;

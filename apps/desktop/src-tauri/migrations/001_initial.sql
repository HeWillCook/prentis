CREATE TABLE subjects (id TEXT PRIMARY KEY);
CREATE TABLE threads (id TEXT PRIMARY KEY, subject TEXT NOT NULL REFERENCES subjects);
CREATE TABLE artifacts (id TEXT PRIMARY KEY, thread TEXT NOT NULL REFERENCES threads, version INTEGER NOT NULL);
CREATE TABLE drafts (subject TEXT PRIMARY KEY REFERENCES subjects, revision INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE turns (thread TEXT NOT NULL REFERENCES threads, position INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(thread,position));
CREATE TABLE submissions (
  id TEXT PRIMARY KEY, artifact TEXT NOT NULL REFERENCES artifacts, version INTEGER NOT NULL,
  submitted_at INTEGER NOT NULL, work TEXT NOT NULL, correct INTEGER NOT NULL
);
CREATE TABLE help (attempt TEXT PRIMARY KEY REFERENCES submissions, hints INTEGER NOT NULL, exposed INTEGER NOT NULL);
CREATE TABLE assessments (attempt TEXT PRIMARY KEY REFERENCES submissions, body TEXT NOT NULL);
INSERT INTO subjects VALUES ('os');
INSERT INTO threads VALUES ('wake','os'),('questions','os'),('export','os');
INSERT INTO artifacts VALUES ('first-trace','wake',1),('photo-export','export',1);
PRAGMA user_version=1;

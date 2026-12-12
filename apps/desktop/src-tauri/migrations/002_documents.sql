CREATE TABLE documents (
  subject TEXT NOT NULL REFERENCES subjects,
  id TEXT NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (subject, id)
);
PRAGMA user_version=2;

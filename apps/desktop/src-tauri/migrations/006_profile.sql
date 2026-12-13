CREATE TABLE learner_profile(
    id INTEGER PRIMARY KEY CHECK (id = 1),
    body TEXT NOT NULL
);
PRAGMA user_version=6;

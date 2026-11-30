CREATE TABLE IF NOT EXISTS project_access (
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  PRIMARY KEY (user_id, project_id)
);

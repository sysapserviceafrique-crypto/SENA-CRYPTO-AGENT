CREATE TABLE IF NOT EXISTS simulations (
  id TEXT PRIMARY KEY,
  actif TEXT NOT NULL,
  capital_initial_usd REAL NOT NULL,
  resultat_net_usd REAL NOT NULL,
  rendement_pct REAL NOT NULL,
  details_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_simulations_created_at ON simulations(created_at DESC);
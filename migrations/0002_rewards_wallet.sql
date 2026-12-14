PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS reward_campaigns (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,
  title TEXT NOT NULL,
  reward_asset TEXT,
  reward_amount REAL,
  eligibility_country TEXT,
  start_at TEXT,
  end_at TEXT,
  requirements TEXT,
  deposit_required TEXT,
  fee_notes TEXT,
  status TEXT NOT NULL DEFAULT 'A_VERIFIER',
  official_url TEXT NOT NULL,
  source_url TEXT,
  last_verified_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reward_campaigns_verified ON reward_campaigns(last_verified_at DESC);
CREATE INDEX IF NOT EXISTS idx_reward_campaigns_status ON reward_campaigns(status);

CREATE TABLE IF NOT EXISTS reward_tasks (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  task_name TEXT NOT NULL,
  task_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'A_VERIFIER',
  requires_user INTEGER NOT NULL DEFAULT 1,
  official_url TEXT,
  evidence_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (campaign_id) REFERENCES reward_campaigns(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_reward_tasks_status ON reward_tasks(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_reward_tasks_campaign ON reward_tasks(campaign_id);

CREATE TABLE IF NOT EXISTS reward_events (
  id TEXT PRIMARY KEY,
  campaign_id TEXT,
  event_type TEXT NOT NULL,
  asset TEXT,
  amount REAL,
  tx_hash TEXT,
  status TEXT NOT NULL DEFAULT 'A_VERIFIER',
  recorded_at TEXT NOT NULL,
  evidence_json TEXT,
  FOREIGN KEY (campaign_id) REFERENCES reward_campaigns(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_reward_events_recorded ON reward_events(recorded_at DESC);

CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY,
  run_type TEXT NOT NULL,
  status TEXT NOT NULL,
  details_json TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agent_runs_finished ON agent_runs(finished_at DESC);

CREATE TABLE IF NOT EXISTS wallet_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  network TEXT NOT NULL,
  asset TEXT NOT NULL,
  balance REAL NOT NULL,
  checked_at TEXT NOT NULL,
  wallet_address TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wallet_snapshots_address ON wallet_snapshots(network, wallet_address, checked_at DESC);

CREATE TABLE IF NOT EXISTS wallet_token_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  network TEXT NOT NULL,
  token_contract TEXT NOT NULL,
  token_symbol TEXT NOT NULL,
  token_name TEXT,
  balance REAL NOT NULL,
  usd_value REAL,
  source TEXT,
  checked_at TEXT NOT NULL,
  wallet_address TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_wallet_token_snapshots_address ON wallet_token_snapshots(network, wallet_address, checked_at DESC);

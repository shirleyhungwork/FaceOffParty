CREATE TABLE users(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, created_at timestamptz DEFAULT now());
CREATE TABLE rooms(code text PRIMARY KEY, host_id uuid REFERENCES users(id), mode text NOT NULL, max_players int NOT NULL, created_at timestamptz DEFAULT now());
CREATE TABLE sessions(id serial PRIMARY KEY, room_code text REFERENCES rooms(code), champion_id uuid REFERENCES users(id), played_at timestamptz DEFAULT now());
CREATE TABLE game_results(id serial PRIMARY KEY, session_id int REFERENCES sessions(id) ON DELETE CASCADE, user_id uuid REFERENCES users(id), game text NOT NULL, score int NOT NULL, rank int NOT NULL, points int NOT NULL);
CREATE INDEX ON game_results(user_id);

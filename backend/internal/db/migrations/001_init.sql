CREATE TABLE IF NOT EXISTS rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    budget_eur INTEGER,
    event_info TEXT NOT NULL DEFAULT '',
    admin_token TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'DRAWN')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    drawn_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    slot_number INTEGER NOT NULL,
    gift_hint TEXT NOT NULL DEFAULT '',
    opened_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (room_id, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_participants_room_id ON participants(room_id);

CREATE TABLE IF NOT EXISTS pairings (
    room_id UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
    giver_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    receiver_id UUID NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
    PRIMARY KEY (room_id, giver_id),
    UNIQUE (room_id, receiver_id),
    CHECK (giver_id <> receiver_id)
);

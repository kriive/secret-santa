package secret

import (
	"testing"

	"github.com/google/uuid"
)

func TestGenerateCyclePairing_TooFew(t *testing.T) {
	for n := 0; n < MinParticipants; n++ {
		ids := make([]uuid.UUID, n)
		for i := range ids {
			ids[i] = uuid.New()
		}
		if _, err := GenerateCyclePairing(ids); err == nil {
			t.Fatalf("expected error for %d participants, got nil", n)
		}
	}
}

func TestGenerateCyclePairing_DuplicateIDs(t *testing.T) {
	id := uuid.New()
	_, err := GenerateCyclePairing([]uuid.UUID{id, id, uuid.New()})
	if err == nil {
		t.Fatal("expected error for duplicate IDs, got nil")
	}
}

func TestGenerateCyclePairing_ValidHamiltonianCycle(t *testing.T) {
	sizes := []int{3, 4, 5, 10, 50}
	for _, n := range sizes {
		ids := make([]uuid.UUID, n)
		for i := range ids {
			ids[i] = uuid.New()
		}

		for iter := 0; iter < 500; iter++ {
			pairings, err := GenerateCyclePairing(ids)
			if err != nil {
				t.Fatalf("n=%d iter=%d unexpected error: %v", n, iter, err)
			}
			if len(pairings) != n {
				t.Fatalf("n=%d expected %d pairings, got %d", n, n, len(pairings))
			}

			receivers := make(map[uuid.UUID]struct{}, n)
			for giver, receiver := range pairings {
				if giver == receiver {
					t.Fatalf("n=%d self-pairing detected for %s", n, giver)
				}
				if _, seen := receivers[receiver]; seen {
					t.Fatalf("n=%d duplicate receiver %s", n, receiver)
				}
				receivers[receiver] = struct{}{}
			}

			// Verify single cycle of length N (hence no 2-cycles either).
			visited := make(map[uuid.UUID]bool, n)
			cur := ids[0]
			for step := 0; step < n; step++ {
				if visited[cur] {
					t.Fatalf("n=%d cycle closed early at step %d", n, step)
				}
				visited[cur] = true
				cur = pairings[cur]
			}
			if cur != ids[0] {
				t.Fatalf("n=%d did not return to start node after %d steps", n, n)
			}
		}
	}
}

func TestGenerateCyclePairing_Distribution(t *testing.T) {
	n := 4
	ids := []uuid.UUID{uuid.New(), uuid.New(), uuid.New(), uuid.New()}
	seenReceiversForZero := make(map[uuid.UUID]int)

	for iter := 0; iter < 600; iter++ {
		pairings, err := GenerateCyclePairing(ids)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		seenReceiversForZero[pairings[ids[0]]]++
	}

	if len(seenReceiversForZero) != n-1 {
		t.Fatalf("expected all %d other participants to be drawn for ids[0], got %d", n-1, len(seenReceiversForZero))
	}
}

func TestGenerateToken(t *testing.T) {
	seen := make(map[string]struct{}, 1000)
	for i := 0; i < 1000; i++ {
		tok, err := GenerateToken()
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if len(tok) != 22 {
			t.Fatalf("expected token length 22, got %d (%q)", len(tok), tok)
		}
		if _, dup := seen[tok]; dup {
			t.Fatalf("duplicate token generated: %q", tok)
		}
		seen[tok] = struct{}{}
	}
}

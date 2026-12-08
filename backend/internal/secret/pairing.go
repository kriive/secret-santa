package secret

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"

	"github.com/google/uuid"
)

// MinParticipants is the minimum number of participants required to draw pairings.
const MinParticipants = 3

var (
	// ErrTooFewParticipants is returned when fewer than MinParticipants IDs are supplied.
	ErrTooFewParticipants = errors.New("servono almeno 3 partecipanti per avviare il sorteggio")
	// ErrDuplicateParticipantID is returned when duplicate participant IDs are supplied.
	ErrDuplicateParticipantID = errors.New("partecipanti duplicati nel sorteggio")
)

// GenerateCyclePairing produces a cryptographically random Secret Santa assignment
// arranged as a single Hamiltonian cycle over all participant IDs.
// Because N >= 3 and every vertex lies on one cycle of length N, there are zero
// self-pairings (i -> i) and zero reciprocal 2-cycles (A -> B and B -> A).
func GenerateCyclePairing(ids []uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	n := len(ids)
	if n < MinParticipants {
		return nil, ErrTooFewParticipants
	}

	seen := make(map[uuid.UUID]struct{}, n)
	perm := make([]uuid.UUID, n)
	for i, id := range ids {
		if _, dup := seen[id]; dup {
			return nil, ErrDuplicateParticipantID
		}
		seen[id] = struct{}{}
		perm[i] = id
	}

	for i := n - 1; i > 0; i-- {
		jBig, err := rand.Int(rand.Reader, big.NewInt(int64(i+1)))
		if err != nil {
			return nil, fmt.Errorf("crypto/rand shuffle: %w", err)
		}
		j := int(jBig.Int64())
		perm[i], perm[j] = perm[j], perm[i]
	}

	pairings := make(map[uuid.UUID]uuid.UUID, n)
	for i := 0; i < n; i++ {
		giver := perm[i]
		receiver := perm[(i+1)%n]
		pairings[giver] = receiver
	}

	return pairings, nil
}

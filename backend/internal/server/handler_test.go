package server

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/kriive/secret-santa/backend/internal/api"
	"github.com/kriive/secret-santa/backend/internal/secret"
	"github.com/kriive/secret-santa/backend/internal/store"
)

type memoryRoom struct {
	name              string
	budgetEur         *int
	eventInfo         string
	adminToken        string
	status            api.RoomStatus
	adminParticipates bool
	createdAt         time.Time
	drawnAt           *time.Time
	participants      []*memoryParticipant
	pairings          map[uuid.UUID]uuid.UUID
}

type memoryParticipant struct {
	id          uuid.UUID
	displayName string
	token       string
	isAdmin     bool
	slotNumber  int
	giftHint    string
	opened      bool
}

type memoryStore struct {
	mu    sync.Mutex
	rooms map[string]*memoryRoom
	byTok map[string]*struct {
		room *memoryRoom
		p    *memoryParticipant
	}
}

func newMemoryStore() *memoryStore {
	return &memoryStore{
		rooms: make(map[string]*memoryRoom),
		byTok: make(map[string]*struct {
			room *memoryRoom
			p    *memoryParticipant
		}),
	}
}

func (m *memoryStore) Ping(context.Context) error { return nil }

func (m *memoryStore) CreateRoom(_ context.Context, req api.CreateRoomRequest) (api.AdminRoomResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	name := strings.TrimSpace(req.Name)
	if name == "" {
		return api.AdminRoomResponse{}, &store.ValidationError{Code: "INVALID_ROOM_NAME", Message: "Nome non valido"}
	}
	if req.AdminParticipates && (req.AdminName == nil || strings.TrimSpace(*req.AdminName) == "") {
		return api.AdminRoomResponse{}, &store.ValidationError{Code: "MISSING_ADMIN_NAME", Message: "Nome admin obbligatorio"}
	}

	adminToken, _ := secret.GenerateToken()
	eventInfo := ""
	if req.EventInfo != nil {
		eventInfo = strings.TrimSpace(*req.EventInfo)
	}
	room := &memoryRoom{
		name:              name,
		budgetEur:         req.BudgetEur,
		eventInfo:         eventInfo,
		adminToken:        adminToken,
		status:            api.OPEN,
		adminParticipates: req.AdminParticipates,
		createdAt:         time.Now().UTC(),
		pairings:          make(map[uuid.UUID]uuid.UUID),
	}

	add := func(displayName string, isAdmin bool) error {
		trimmed := strings.TrimSpace(displayName)
		for _, existing := range room.participants {
			if strings.EqualFold(existing.displayName, trimmed) {
				return &store.ValidationError{Code: "DUPLICATE_PARTICIPANT", Message: "Nome duplicato"}
			}
		}
		tok, _ := secret.GenerateToken()
		p := &memoryParticipant{
			id:          uuid.New(),
			displayName: trimmed,
			token:       tok,
			isAdmin:     isAdmin,
			slotNumber:  len(room.participants) + 1,
		}
		room.participants = append(room.participants, p)
		m.byTok[tok] = &struct {
			room *memoryRoom
			p    *memoryParticipant
		}{room: room, p: p}
		return nil
	}

	if req.AdminParticipates {
		if err := add(*req.AdminName, true); err != nil {
			return api.AdminRoomResponse{}, err
		}
	}
	for _, n := range req.Participants {
		if strings.TrimSpace(n) == "" {
			continue
		}
		if err := add(n, false); err != nil {
			return api.AdminRoomResponse{}, err
		}
	}

	m.rooms[adminToken] = room
	return toAdminRoomResp(room), nil
}

func (m *memoryStore) GetAdminRoom(_ context.Context, adminToken string) (api.AdminRoomResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	room, ok := m.rooms[adminToken]
	if !ok {
		return api.AdminRoomResponse{}, store.ErrNotFound
	}
	return toAdminRoomResp(room), nil
}

func (m *memoryStore) AddParticipant(_ context.Context, adminToken string, displayName string) (api.AdminParticipant, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	room, ok := m.rooms[adminToken]
	if !ok {
		return api.AdminParticipant{}, store.ErrNotFound
	}
	if room.status != api.OPEN {
		return api.AdminParticipant{}, store.ErrRoomAlreadyDrawn
	}
	trimmed := strings.TrimSpace(displayName)
	if trimmed == "" {
		return api.AdminParticipant{}, &store.ValidationError{Code: "INVALID_PARTICIPANT_NAME", Message: "Nome non valido"}
	}
	maxSlot := 0
	for _, existing := range room.participants {
		if strings.EqualFold(existing.displayName, trimmed) {
			return api.AdminParticipant{}, store.ErrDuplicateName
		}
		if existing.slotNumber > maxSlot {
			maxSlot = existing.slotNumber
		}
	}
	tok, _ := secret.GenerateToken()
	p := &memoryParticipant{
		id:          uuid.New(),
		displayName: trimmed,
		token:       tok,
		slotNumber:  maxSlot + 1,
	}
	room.participants = append(room.participants, p)
	m.byTok[tok] = &struct {
		room *memoryRoom
		p    *memoryParticipant
	}{room: room, p: p}
	return toAdminParticipant(p), nil
}

func (m *memoryStore) RemoveParticipant(_ context.Context, adminToken string, participantID uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	room, ok := m.rooms[adminToken]
	if !ok {
		return store.ErrNotFound
	}
	if room.status != api.OPEN {
		return store.ErrRoomAlreadyDrawn
	}
	for i, p := range room.participants {
		if p.id == participantID {
			delete(m.byTok, p.token)
			room.participants = append(room.participants[:i], room.participants[i+1:]...)
			return nil
		}
	}
	return store.ErrNotFound
}

func (m *memoryStore) StartDraw(_ context.Context, adminToken string) (api.AdminRoomResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	room, ok := m.rooms[adminToken]
	if !ok {
		return api.AdminRoomResponse{}, store.ErrNotFound
	}
	if room.status != api.OPEN {
		return api.AdminRoomResponse{}, store.ErrRoomAlreadyDrawn
	}
	if len(room.participants) < secret.MinParticipants {
		return api.AdminRoomResponse{}, store.ErrTooFewParticipants
	}
	ids := make([]uuid.UUID, len(room.participants))
	for i, p := range room.participants {
		ids[i] = p.id
	}
	pairings, err := secret.GenerateCyclePairing(ids)
	if err != nil {
		return api.AdminRoomResponse{}, err
	}
	now := time.Now().UTC()
	room.pairings = pairings
	room.status = api.DRAWN
	room.drawnAt = &now
	return toAdminRoomResp(room), nil
}

func (m *memoryStore) GetParticipantView(_ context.Context, participantToken string) (api.ParticipantViewResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	entry, ok := m.byTok[participantToken]
	if !ok {
		return api.ParticipantViewResponse{}, store.ErrNotFound
	}
	entry.p.opened = true
	participantNames := make([]string, 0, len(entry.room.participants))
	var organizerName *string
	for _, p := range entry.room.participants {
		participantNames = append(participantNames, p.displayName)
		if p.isAdmin {
			nameCopy := p.displayName
			organizerName = &nameCopy
		}
	}
	resp := api.ParticipantViewResponse{
		Room: api.ParticipantRoomSummary{
			Name:             entry.room.name,
			BudgetEur:        entry.room.budgetEur,
			EventInfo:        entry.room.eventInfo,
			Status:           entry.room.status,
			ParticipantCount: len(participantNames),
			MinParticipants:  secret.MinParticipants,
			OrganizerName:    organizerName,
			ParticipantNames: participantNames,
			DrawnAt:          entry.room.drawnAt,
		},
		Me: api.ParticipantSelf{
			Id:          entry.p.id,
			DisplayName: entry.p.displayName,
			SlotNumber:  entry.p.slotNumber,
			GiftHint:    entry.p.giftHint,
		},
	}
	if entry.room.status == api.DRAWN {
		recID := entry.room.pairings[entry.p.id]
		for _, cand := range entry.room.participants {
			if cand.id == recID {
				resp.Assignment = &api.Assignment{
					DisplayName: cand.displayName,
					GiftHint:    cand.giftHint,
					SlotNumber:  cand.slotNumber,
				}
				break
			}
		}
	}
	return resp, nil
}

func (m *memoryStore) UpdateGiftHint(_ context.Context, participantToken string, giftHint string) (api.GiftHintResponse, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	entry, ok := m.byTok[participantToken]
	if !ok {
		return api.GiftHintResponse{}, store.ErrNotFound
	}
	entry.p.giftHint = strings.TrimSpace(giftHint)
	return api.GiftHintResponse{GiftHint: entry.p.giftHint}, nil
}

func toAdminParticipant(p *memoryParticipant) api.AdminParticipant {
	return api.AdminParticipant{
		Id:          p.id,
		DisplayName: p.displayName,
		Token:       p.token,
		IsAdmin:     p.isAdmin,
		SlotNumber:  p.slotNumber,
		HasHint:     strings.TrimSpace(p.giftHint) != "",
		Opened:      p.opened,
	}
}

func toAdminRoomResp(r *memoryRoom) api.AdminRoomResponse {
	participants := make([]api.AdminParticipant, len(r.participants))
	for i, p := range r.participants {
		participants[i] = toAdminParticipant(p)
	}
	return api.AdminRoomResponse{
		AdminToken:        r.adminToken,
		Name:              r.name,
		BudgetEur:         r.budgetEur,
		EventInfo:         r.eventInfo,
		Status:            r.status,
		AdminParticipates: r.adminParticipates,
		MinParticipants:   secret.MinParticipants,
		CreatedAt:         r.createdAt,
		DrawnAt:           r.drawnAt,
		Participants:      participants,
	}
}

func newTestRouter(t *testing.T) http.Handler {
	t.Helper()
	staticDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(staticDir, "index.html"), []byte("<html><body>Babbo Segreto</body></html>"), 0o600); err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	h := NewHandler(newMemoryStore(), nil)
	strict := api.NewStrictHandler(h, nil)
	api.HandlerFromMux(strict, mux)
	mux.Handle("/", NewSPAHandler(staticDir))
	return SecurityHeaders(mux)
}

func TestEndToEndFlow_AndBlindAdminInvariant(t *testing.T) {
	router := newTestRouter(t)

	// 1. Create room with 2 participants (admin Marco + Giulia)
	createBody, _ := json.Marshal(map[string]any{
		"name":              "Natale in Piazza",
		"budgetEur":         25,
		"eventInfo":         "24 dicembre · Cena",
		"adminParticipates": true,
		"adminName":         "Marco",
		"participants":      []string{"Giulia"},
	})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/rooms", bytes.NewReader(createBody))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
	}

	var room api.AdminRoomResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &room); err != nil {
		t.Fatal(err)
	}
	if len(room.Participants) != 2 || !room.Participants[0].IsAdmin {
		t.Fatalf("unexpected participants: %+v", room.Participants)
	}

	// 2. Drawing with < 3 participants must fail with 400
	req = httptest.NewRequest(http.MethodPost, "/api/v1/admin/rooms/"+room.AdminToken+"/draw", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 when <3 participants, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Add 3rd participant (Chiara)
	addBody, _ := json.Marshal(map[string]string{"displayName": "Chiara"})
	req = httptest.NewRequest(http.MethodPost, "/api/v1/admin/rooms/"+room.AdminToken+"/participants", bytes.NewReader(addBody))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 adding Chiara, got %d: %s", rec.Code, rec.Body.String())
	}

	// 4. Chiara updates her gift hint before draw
	var chiara api.AdminParticipant
	_ = json.Unmarshal(rec.Body.Bytes(), &chiara)
	hintBody, _ := json.Marshal(map[string]string{"giftHint": "Vinili jazz e matcha"})
	req = httptest.NewRequest(http.MethodPut, "/api/v1/participants/"+chiara.Token+"/hint", bytes.NewReader(hintBody))
	req.Header.Set("Content-Type", "application/json")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 updating hint, got %d: %s", rec.Code, rec.Body.String())
	}

	// 5. Start draw -> 200, and verify NO pairing/assignment keys appear in admin response
	req = httptest.NewRequest(http.MethodPost, "/api/v1/admin/rooms/"+room.AdminToken+"/draw", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 starting draw, got %d: %s", rec.Code, rec.Body.String())
	}
	rawAdminJSON := rec.Body.String()
	for _, forbidden := range []string{"assignment", "receiver", "pairing", "Vinili jazz"} {
		if strings.Contains(rawAdminJSON, forbidden) {
			t.Fatalf("admin draw response leaked forbidden field %q: %s", forbidden, rawAdminJSON)
		}
	}

	// 6. Second draw -> 409 Conflict
	req = httptest.NewRequest(http.MethodPost, "/api/v1/admin/rooms/"+room.AdminToken+"/draw", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 on duplicate draw, got %d", rec.Code)
	}

	// 7. Fetch admin room to get all 3 tokens, then verify each participant's assignment
	req = httptest.NewRequest(http.MethodGet, "/api/v1/admin/rooms/"+room.AdminToken, nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if err := json.Unmarshal(rec.Body.Bytes(), &room); err != nil {
		t.Fatal(err)
	}

	assignedTo := make(map[string]string)
	for _, p := range room.Participants {
		req = httptest.NewRequest(http.MethodGet, "/api/v1/participants/"+p.Token, nil)
		rec = httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200 for participant %s, got %d", p.DisplayName, rec.Code)
		}
		var view api.ParticipantViewResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &view); err != nil {
			t.Fatal(err)
		}
		if view.Assignment == nil {
			t.Fatalf("expected non-nil assignment for %s", p.DisplayName)
		}
		if view.Assignment.DisplayName == p.DisplayName {
			t.Fatalf("self-pairing for %s", p.DisplayName)
		}
		if view.Room.OrganizerName == nil || *view.Room.OrganizerName != "Marco" {
			t.Fatalf("expected organizerName Marco, got %v", view.Room.OrganizerName)
		}
		if len(view.Room.ParticipantNames) != 3 {
			t.Fatalf("expected 3 participantNames, got %v", view.Room.ParticipantNames)
		}
		if view.Room.MinParticipants != secret.MinParticipants {
			t.Fatalf("expected minParticipants %d, got %d", secret.MinParticipants, view.Room.MinParticipants)
		}
		assignedTo[p.DisplayName] = view.Assignment.DisplayName
	}
	if len(assignedTo) != 3 {
		t.Fatalf("expected 3 distinct givers, got %d", len(assignedTo))
	}
}

func TestSPAFallbackAndSecurityHeaders(t *testing.T) {
	router := newTestRouter(t)

	req := httptest.NewRequest(http.MethodGet, "/admin/someToken123", nil)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 SPA fallback, got %d", rec.Code)
	}
	if got := rec.Header().Get("Referrer-Policy"); got != "no-referrer" {
		t.Fatalf("expected Referrer-Policy=no-referrer, got %q", got)
	}
	if !strings.Contains(rec.Body.String(), "Babbo Segreto") {
		t.Fatalf("expected index.html body, got %q", rec.Body.String())
	}

	// Unknown /api path must 404, not fall back to index.html
	req = httptest.NewRequest(http.MethodGet, "/api/v1/does-not-exist", nil)
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for unknown API route, got %d", rec.Code)
	}
}

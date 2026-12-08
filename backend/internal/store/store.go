package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/kriive/secret-santa/backend/internal/api"
	"github.com/kriive/secret-santa/backend/internal/secret"
)

var (
	ErrNotFound           = errors.New("risorsa non trovata")
	ErrValidation         = errors.New("dati non validi")
	ErrDuplicateName      = errors.New("esiste già un partecipante con questo nome")
	ErrRoomAlreadyDrawn   = errors.New("il sorteggio è già stato avviato per questa stanza")
	ErrTooFewParticipants = errors.New("servono almeno 3 partecipanti per avviare il sorteggio")
)

// ValidationError carries a specific Italian error message and machine-readable code.
type ValidationError struct {
	Code    string
	Message string
}

func (e *ValidationError) Error() string {
	return e.Message
}

func (e *ValidationError) Unwrap() error {
	return ErrValidation
}

// Store defines persistence operations for Babbo Segreto.
type Store interface {
	Ping(ctx context.Context) error
	CreateRoom(ctx context.Context, req api.CreateRoomRequest) (api.AdminRoomResponse, error)
	GetAdminRoom(ctx context.Context, adminToken string) (api.AdminRoomResponse, error)
	AddParticipant(ctx context.Context, adminToken string, displayName string) (api.AdminParticipant, error)
	RemoveParticipant(ctx context.Context, adminToken string, participantID uuid.UUID) error
	StartDraw(ctx context.Context, adminToken string) (api.AdminRoomResponse, error)
	GetParticipantView(ctx context.Context, participantToken string) (api.ParticipantViewResponse, error)
	UpdateGiftHint(ctx context.Context, participantToken string, giftHint string) (api.GiftHintResponse, error)
}

// PostgresStore implements Store backed by PostgreSQL (pgxpool).
type PostgresStore struct {
	pool *pgxpool.Pool
}

// NewPostgresStore creates a PostgresStore using the given connection pool.
func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool}
}

func (s *PostgresStore) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}

type participantDraft struct {
	displayName string
	isAdmin     bool
}

func normalizeRoomInput(req api.CreateRoomRequest) (
	name string,
	budgetEur *int,
	eventInfo string,
	drafts []participantDraft,
	err error,
) {
	name = strings.TrimSpace(req.Name)
	if name == "" || utf8.RuneCountInString(name) > 120 {
		return "", nil, "", nil, &ValidationError{
			Code:    "INVALID_ROOM_NAME",
			Message: "Inserisci un nome per la stanza (massimo 120 caratteri).",
		}
	}

	if req.BudgetEur != nil {
		if *req.BudgetEur < 1 || *req.BudgetEur > 100000 {
			return "", nil, "", nil, &ValidationError{
				Code:    "INVALID_BUDGET",
				Message: "Il budget deve essere compreso tra €1 e €100.000.",
			}
		}
		v := *req.BudgetEur
		budgetEur = &v
	}

	if req.EventInfo != nil {
		eventInfo = strings.TrimSpace(*req.EventInfo)
		if utf8.RuneCountInString(eventInfo) > 200 {
			return "", nil, "", nil, &ValidationError{
				Code:    "INVALID_EVENT_INFO",
				Message: "I dettagli della consegna non possono superare 200 caratteri.",
			}
		}
	}

	seenNames := make(map[string]struct{})
	addDraft := func(raw string, isAdmin bool) error {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" || utf8.RuneCountInString(trimmed) > 80 {
			return &ValidationError{
				Code:    "INVALID_PARTICIPANT_NAME",
				Message: "Ogni partecipante deve avere un nome valido (1–80 caratteri).",
			}
		}
		key := strings.ToLower(trimmed)
		if _, exists := seenNames[key]; exists {
			return &ValidationError{
				Code:    "DUPLICATE_PARTICIPANT",
				Message: fmt.Sprintf("Il nome \"%s\" compare più di una volta.", trimmed),
			}
		}
		seenNames[key] = struct{}{}
		drafts = append(drafts, participantDraft{displayName: trimmed, isAdmin: isAdmin})
		return nil
	}

	if req.AdminParticipates {
		adminName := ""
		if req.AdminName != nil {
			adminName = *req.AdminName
		}
		if strings.TrimSpace(adminName) == "" {
			return "", nil, "", nil, &ValidationError{
				Code:    "MISSING_ADMIN_NAME",
				Message: "Inserisci il tuo nome se partecipi al sorteggio.",
			}
		}
		if err := addDraft(adminName, true); err != nil {
			return "", nil, "", nil, err
		}
	}

	for _, raw := range req.Participants {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		if err := addDraft(trimmed, false); err != nil {
			return "", nil, "", nil, err
		}
	}

	if len(drafts) > 100 {
		return "", nil, "", nil, &ValidationError{
			Code:    "TOO_MANY_PARTICIPANTS",
			Message: "Puoi aggiungere al massimo 100 partecipanti.",
		}
	}

	return name, budgetEur, eventInfo, drafts, nil
}

func (s *PostgresStore) CreateRoom(ctx context.Context, req api.CreateRoomRequest) (api.AdminRoomResponse, error) {
	name, budgetEur, eventInfo, drafts, err := normalizeRoomInput(req)
	if err != nil {
		return api.AdminRoomResponse{}, err
	}

	adminToken, err := secret.GenerateToken()
	if err != nil {
		return api.AdminRoomResponse{}, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return api.AdminRoomResponse{}, fmt.Errorf("begin create room tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var roomID uuid.UUID
	var createdAt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO rooms (name, budget_eur, event_info, admin_token, status)
		VALUES ($1, $2, $3, $4, 'OPEN')
		RETURNING id, created_at
	`, name, budgetEur, eventInfo, adminToken).Scan(&roomID, &createdAt)
	if err != nil {
		return api.AdminRoomResponse{}, fmt.Errorf("insert room: %w", err)
	}

	participants := make([]api.AdminParticipant, 0, len(drafts))
	for i, draft := range drafts {
		token, err := secret.GenerateToken()
		if err != nil {
			return api.AdminRoomResponse{}, err
		}
		slotNumber := i + 1
		var pID uuid.UUID
		err = tx.QueryRow(ctx, `
			INSERT INTO participants (room_id, display_name, token, is_admin, slot_number)
			VALUES ($1, $2, $3, $4, $5)
			RETURNING id
		`, roomID, draft.displayName, token, draft.isAdmin, slotNumber).Scan(&pID)
		if err != nil {
			return api.AdminRoomResponse{}, fmt.Errorf("insert participant: %w", err)
		}

		participants = append(participants, api.AdminParticipant{
			Id:          pID,
			DisplayName: draft.displayName,
			Token:       token,
			IsAdmin:     draft.isAdmin,
			SlotNumber:  slotNumber,
			HasHint:     false,
			Opened:      false,
		})
	}

	if err := tx.Commit(ctx); err != nil {
		return api.AdminRoomResponse{}, fmt.Errorf("commit create room: %w", err)
	}

	return api.AdminRoomResponse{
		AdminToken:        adminToken,
		Name:              name,
		BudgetEur:         budgetEur,
		EventInfo:         eventInfo,
		Status:            api.OPEN,
		AdminParticipates: req.AdminParticipates,
		MinParticipants:   secret.MinParticipants,
		CreatedAt:         createdAt,
		DrawnAt:           nil,
		Participants:      participants,
	}, nil
}

func loadAdminRoomTx(ctx context.Context, q interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}, adminToken string, forUpdate bool) (uuid.UUID, api.AdminRoomResponse, error) {
	query := `
		SELECT id, name, budget_eur, event_info, admin_token, status, created_at, drawn_at
		FROM rooms
		WHERE admin_token = $1
	`
	if forUpdate {
		query += ` FOR UPDATE`
	}

	var roomID uuid.UUID
	var resp api.AdminRoomResponse
	var statusStr string
	err := q.QueryRow(ctx, query, adminToken).Scan(
		&roomID,
		&resp.Name,
		&resp.BudgetEur,
		&resp.EventInfo,
		&resp.AdminToken,
		&statusStr,
		&resp.CreatedAt,
		&resp.DrawnAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, api.AdminRoomResponse{}, ErrNotFound
	}
	if err != nil {
		return uuid.Nil, api.AdminRoomResponse{}, fmt.Errorf("query admin room: %w", err)
	}
	resp.Status = api.RoomStatus(statusStr)
	resp.MinParticipants = secret.MinParticipants

	// Note: pairings table is NEVER queried in any admin path.
	rows, err := q.Query(ctx, `
		SELECT id, display_name, token, is_admin, slot_number,
		       (length(trim(gift_hint)) > 0) AS has_hint,
		       (opened_at IS NOT NULL) AS opened
		FROM participants
		WHERE room_id = $1
		ORDER BY slot_number ASC
	`, roomID)
	if err != nil {
		return uuid.Nil, api.AdminRoomResponse{}, fmt.Errorf("query participants: %w", err)
	}
	defer rows.Close()

	resp.Participants = make([]api.AdminParticipant, 0)
	for rows.Next() {
		var p api.AdminParticipant
		if err := rows.Scan(
			&p.Id,
			&p.DisplayName,
			&p.Token,
			&p.IsAdmin,
			&p.SlotNumber,
			&p.HasHint,
			&p.Opened,
		); err != nil {
			return uuid.Nil, api.AdminRoomResponse{}, fmt.Errorf("scan participant: %w", err)
		}
		if p.IsAdmin {
			resp.AdminParticipates = true
		}
		resp.Participants = append(resp.Participants, p)
	}
	if err := rows.Err(); err != nil {
		return uuid.Nil, api.AdminRoomResponse{}, fmt.Errorf("iterate participants: %w", err)
	}

	return roomID, resp, nil
}

func (s *PostgresStore) GetAdminRoom(ctx context.Context, adminToken string) (api.AdminRoomResponse, error) {
	_, resp, err := loadAdminRoomTx(ctx, s.pool, adminToken, false)
	return resp, err
}

func (s *PostgresStore) AddParticipant(ctx context.Context, adminToken string, displayName string) (api.AdminParticipant, error) {
	trimmed := strings.TrimSpace(displayName)
	if trimmed == "" || utf8.RuneCountInString(trimmed) > 80 {
		return api.AdminParticipant{}, &ValidationError{
			Code:    "INVALID_PARTICIPANT_NAME",
			Message: "Inserisci un nome valido (1–80 caratteri).",
		}
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return api.AdminParticipant{}, fmt.Errorf("begin add participant: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	roomID, room, err := loadAdminRoomTx(ctx, tx, adminToken, true)
	if err != nil {
		return api.AdminParticipant{}, err
	}
	if room.Status != api.OPEN {
		return api.AdminParticipant{}, ErrRoomAlreadyDrawn
	}
	if len(room.Participants) >= 100 {
		return api.AdminParticipant{}, &ValidationError{
			Code:    "TOO_MANY_PARTICIPANTS",
			Message: "Numero massimo di 100 partecipanti raggiunto.",
		}
	}

	maxSlot := 0
	for _, p := range room.Participants {
		if strings.EqualFold(p.DisplayName, trimmed) {
			return api.AdminParticipant{}, ErrDuplicateName
		}
		if p.SlotNumber > maxSlot {
			maxSlot = p.SlotNumber
		}
	}

	token, err := secret.GenerateToken()
	if err != nil {
		return api.AdminParticipant{}, err
	}
	nextSlot := maxSlot + 1

	var pID uuid.UUID
	if err := tx.QueryRow(ctx, `
		INSERT INTO participants (room_id, display_name, token, is_admin, slot_number)
		VALUES ($1, $2, $3, FALSE, $4)
		RETURNING id
	`, roomID, trimmed, token, nextSlot).Scan(&pID); err != nil {
		return api.AdminParticipant{}, fmt.Errorf("insert participant: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return api.AdminParticipant{}, fmt.Errorf("commit add participant: %w", err)
	}

	return api.AdminParticipant{
		Id:          pID,
		DisplayName: trimmed,
		Token:       token,
		IsAdmin:     false,
		SlotNumber:  nextSlot,
		HasHint:     false,
		Opened:      false,
	}, nil
}

func (s *PostgresStore) RemoveParticipant(ctx context.Context, adminToken string, participantID uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin remove participant: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var roomID uuid.UUID
	var statusStr string
	err = tx.QueryRow(ctx, `
		SELECT id, status FROM rooms WHERE admin_token = $1 FOR UPDATE
	`, adminToken).Scan(&roomID, &statusStr)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("lock room for remove: %w", err)
	}
	if api.RoomStatus(statusStr) != api.OPEN {
		return ErrRoomAlreadyDrawn
	}

	tag, err := tx.Exec(ctx, `
		DELETE FROM participants WHERE id = $1 AND room_id = $2
	`, participantID, roomID)
	if err != nil {
		return fmt.Errorf("delete participant: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit remove participant: %w", err)
	}
	return nil
}

func (s *PostgresStore) StartDraw(ctx context.Context, adminToken string) (api.AdminRoomResponse, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return api.AdminRoomResponse{}, fmt.Errorf("begin start draw: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	roomID, room, err := loadAdminRoomTx(ctx, tx, adminToken, true)
	if err != nil {
		return api.AdminRoomResponse{}, err
	}
	if room.Status != api.OPEN {
		return api.AdminRoomResponse{}, ErrRoomAlreadyDrawn
	}
	if len(room.Participants) < secret.MinParticipants {
		return api.AdminRoomResponse{}, ErrTooFewParticipants
	}

	ids := make([]uuid.UUID, len(room.Participants))
	for i, p := range room.Participants {
		ids[i] = p.Id
	}

	pairings, err := secret.GenerateCyclePairing(ids)
	if err != nil {
		return api.AdminRoomResponse{}, fmt.Errorf("generate pairings: %w", err)
	}

	for giverID, receiverID := range pairings {
		if _, err := tx.Exec(ctx, `
			INSERT INTO pairings (room_id, giver_id, receiver_id)
			VALUES ($1, $2, $3)
		`, roomID, giverID, receiverID); err != nil {
			return api.AdminRoomResponse{}, fmt.Errorf("insert pairing: %w", err)
		}
	}

	var drawnAt time.Time
	if err := tx.QueryRow(ctx, `
		UPDATE rooms
		SET status = 'DRAWN', drawn_at = NOW()
		WHERE id = $1
		RETURNING drawn_at
	`, roomID).Scan(&drawnAt); err != nil {
		return api.AdminRoomResponse{}, fmt.Errorf("mark room drawn: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return api.AdminRoomResponse{}, fmt.Errorf("commit start draw: %w", err)
	}

	room.Status = api.DRAWN
	room.DrawnAt = &drawnAt
	return room, nil
}

func (s *PostgresStore) GetParticipantView(ctx context.Context, participantToken string) (api.ParticipantViewResponse, error) {
	var (
		roomID     uuid.UUID
		roomName   string
		budgetEur  *int
		eventInfo  string
		statusStr  string
		drawnAt    *time.Time
		selfID     uuid.UUID
		selfName   string
		selfSlot   int
		selfHint   string
		totalCount int
	)

	err := s.pool.QueryRow(ctx, `
		WITH updated AS (
			UPDATE participants
			SET opened_at = COALESCE(opened_at, NOW())
			WHERE token = $1
			RETURNING id, room_id, display_name, slot_number, gift_hint
		)
		SELECT
			r.id, r.name, r.budget_eur, r.event_info, r.status, r.drawn_at,
			u.id, u.display_name, u.slot_number, u.gift_hint,
			(SELECT COUNT(*) FROM participants p2 WHERE p2.room_id = r.id) AS total_count
		FROM updated u
		JOIN rooms r ON r.id = u.room_id
	`, participantToken).Scan(
		&roomID,
		&roomName,
		&budgetEur,
		&eventInfo,
		&statusStr,
		&drawnAt,
		&selfID,
		&selfName,
		&selfSlot,
		&selfHint,
		&totalCount,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.ParticipantViewResponse{}, ErrNotFound
	}
	if err != nil {
		return api.ParticipantViewResponse{}, fmt.Errorf("query participant view: %w", err)
	}

	status := api.RoomStatus(statusStr)

	rows, err := s.pool.Query(ctx, `
		SELECT display_name, is_admin
		FROM participants
		WHERE room_id = $1
		ORDER BY slot_number ASC
	`, roomID)
	if err != nil {
		return api.ParticipantViewResponse{}, fmt.Errorf("query room participants: %w", err)
	}
	defer rows.Close()

	participantNames := make([]string, 0, totalCount)
	var organizerName *string
	for rows.Next() {
		var pName string
		var isAdmin bool
		if err := rows.Scan(&pName, &isAdmin); err != nil {
			return api.ParticipantViewResponse{}, fmt.Errorf("scan room participant: %w", err)
		}
		participantNames = append(participantNames, pName)
		if isAdmin {
			nameCopy := pName
			organizerName = &nameCopy
		}
	}
	if err := rows.Err(); err != nil {
		return api.ParticipantViewResponse{}, fmt.Errorf("iterate room participants: %w", err)
	}

	resp := api.ParticipantViewResponse{
		Room: api.ParticipantRoomSummary{
			Name:             roomName,
			BudgetEur:        budgetEur,
			EventInfo:        eventInfo,
			Status:           status,
			ParticipantCount: len(participantNames),
			MinParticipants:  secret.MinParticipants,
			OrganizerName:    organizerName,
			ParticipantNames: participantNames,
			DrawnAt:          drawnAt,
		},
		Me: api.ParticipantSelf{
			Id:          selfID,
			DisplayName: selfName,
			SlotNumber:  selfSlot,
			GiftHint:    selfHint,
		},
	}

	if status == api.DRAWN {
		var assign api.Assignment
		err := s.pool.QueryRow(ctx, `
			SELECT rec.display_name, rec.gift_hint, rec.slot_number
			FROM pairings pr
			JOIN participants rec ON rec.id = pr.receiver_id
			WHERE pr.room_id = $1 AND pr.giver_id = $2
		`, roomID, selfID).Scan(&assign.DisplayName, &assign.GiftHint, &assign.SlotNumber)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return api.ParticipantViewResponse{}, fmt.Errorf("query assignment: %w", err)
		}
		if err == nil {
			resp.Assignment = &assign
		}
	}

	return resp, nil
}

func (s *PostgresStore) UpdateGiftHint(ctx context.Context, participantToken string, giftHint string) (api.GiftHintResponse, error) {
	trimmed := strings.TrimSpace(giftHint)
	if utf8.RuneCountInString(trimmed) > 500 {
		return api.GiftHintResponse{}, &ValidationError{
			Code:    "INVALID_GIFT_HINT",
			Message: "L'indizio regalo non può superare 500 caratteri.",
		}
	}

	var updated string
	err := s.pool.QueryRow(ctx, `
		UPDATE participants
		SET gift_hint = $2
		WHERE token = $1
		RETURNING gift_hint
	`, participantToken, trimmed).Scan(&updated)
	if errors.Is(err, pgx.ErrNoRows) {
		return api.GiftHintResponse{}, ErrNotFound
	}
	if err != nil {
		return api.GiftHintResponse{}, fmt.Errorf("update gift hint: %w", err)
	}

	return api.GiftHintResponse{GiftHint: updated}, nil
}

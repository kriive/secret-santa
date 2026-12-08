package server

import (
	"context"
	"errors"
	"log/slog"

	"github.com/kriive/secret-santa/backend/internal/api"
	"github.com/kriive/secret-santa/backend/internal/store"
)

// Handler implements the oapi-codegen StrictServerInterface.
type Handler struct {
	store  store.Store
	logger *slog.Logger
}

// NewHandler constructs an API StrictServerInterface handler.
func NewHandler(s store.Store, logger *slog.Logger) *Handler {
	if logger == nil {
		logger = slog.Default()
	}
	return &Handler{store: s, logger: logger}
}

var _ api.StrictServerInterface = (*Handler)(nil)

func errResp(code, msg string) api.ErrorResponse {
	return api.ErrorResponse{Code: code, Error: msg}
}

func (h *Handler) CreateRoom(ctx context.Context, request api.CreateRoomRequestObject) (api.CreateRoomResponseObject, error) {
	if request.Body == nil {
		return api.CreateRoom400JSONResponse(errResp("EMPTY_BODY", "Richiesta non valida.")), nil
	}
	room, err := h.store.CreateRoom(ctx, *request.Body)
	if err != nil {
		var vErr *store.ValidationError
		if errors.As(err, &vErr) {
			return api.CreateRoom400JSONResponse(errResp(vErr.Code, vErr.Message)), nil
		}
		h.logger.Error("create room failed", "error", err)
		return nil, err
	}
	return api.CreateRoom201JSONResponse(room), nil
}

func (h *Handler) GetAdminRoom(ctx context.Context, request api.GetAdminRoomRequestObject) (api.GetAdminRoomResponseObject, error) {
	room, err := h.store.GetAdminRoom(ctx, request.AdminToken)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			return api.GetAdminRoom404JSONResponse(errResp("ROOM_NOT_FOUND", "Stanza non trovata o link admin non valido.")), nil
		}
		h.logger.Error("get admin room failed", "error", err)
		return nil, err
	}
	return api.GetAdminRoom200JSONResponse(room), nil
}

func (h *Handler) AddParticipant(ctx context.Context, request api.AddParticipantRequestObject) (api.AddParticipantResponseObject, error) {
	if request.Body == nil {
		return api.AddParticipant400JSONResponse(errResp("EMPTY_BODY", "Richiesta non valida.")), nil
	}
	p, err := h.store.AddParticipant(ctx, request.AdminToken, request.Body.DisplayName)
	if err != nil {
		var vErr *store.ValidationError
		switch {
		case errors.As(err, &vErr):
			return api.AddParticipant400JSONResponse(errResp(vErr.Code, vErr.Message)), nil
		case errors.Is(err, store.ErrDuplicateName):
			return api.AddParticipant400JSONResponse(errResp("DUPLICATE_PARTICIPANT", err.Error())), nil
		case errors.Is(err, store.ErrNotFound):
			return api.AddParticipant404JSONResponse(errResp("ROOM_NOT_FOUND", "Stanza non trovata.")), nil
		case errors.Is(err, store.ErrRoomAlreadyDrawn):
			return api.AddParticipant409JSONResponse(errResp("ALREADY_DRAWN", "Il sorteggio è già avvenuto: non puoi aggiungere altri partecipanti.")), nil
		default:
			h.logger.Error("add participant failed", "error", err)
			return nil, err
		}
	}
	return api.AddParticipant201JSONResponse(p), nil
}

func (h *Handler) RemoveParticipant(ctx context.Context, request api.RemoveParticipantRequestObject) (api.RemoveParticipantResponseObject, error) {
	err := h.store.RemoveParticipant(ctx, request.AdminToken, request.ParticipantId)
	if err != nil {
		switch {
		case errors.Is(err, store.ErrNotFound):
			return api.RemoveParticipant404JSONResponse(errResp("NOT_FOUND", "Stanza o partecipante non trovato.")), nil
		case errors.Is(err, store.ErrRoomAlreadyDrawn):
			return api.RemoveParticipant409JSONResponse(errResp("ALREADY_DRAWN", "Il sorteggio è già avvenuto: non puoi rimuovere partecipanti.")), nil
		default:
			h.logger.Error("remove participant failed", "error", err)
			return nil, err
		}
	}
	return api.RemoveParticipant204Response{}, nil
}

func (h *Handler) StartDraw(ctx context.Context, request api.StartDrawRequestObject) (api.StartDrawResponseObject, error) {
	room, err := h.store.StartDraw(ctx, request.AdminToken)
	if err != nil {
		switch {
		case errors.Is(err, store.ErrTooFewParticipants):
			return api.StartDraw400JSONResponse(errResp("TOO_FEW_PARTICIPANTS", "Servono almeno 3 partecipanti per avviare il sorteggio.")), nil
		case errors.Is(err, store.ErrNotFound):
			return api.StartDraw404JSONResponse(errResp("ROOM_NOT_FOUND", "Stanza non trovata.")), nil
		case errors.Is(err, store.ErrRoomAlreadyDrawn):
			return api.StartDraw409JSONResponse(errResp("ALREADY_DRAWN", "Il sorteggio è già stato avviato.")), nil
		default:
			h.logger.Error("start draw failed", "error", err)
			return nil, err
		}
	}
	return api.StartDraw200JSONResponse(room), nil
}

func (h *Handler) GetParticipantView(ctx context.Context, request api.GetParticipantViewRequestObject) (api.GetParticipantViewResponseObject, error) {
	view, err := h.store.GetParticipantView(ctx, request.ParticipantToken)
	if err != nil {
		if errors.Is(err, store.ErrNotFound) {
			return api.GetParticipantView404JSONResponse(errResp("PARTICIPANT_NOT_FOUND", "Link segreto non trovato o non più valido.")), nil
		}
		h.logger.Error("get participant view failed", "error", err)
		return nil, err
	}
	return api.GetParticipantView200JSONResponse(view), nil
}

func (h *Handler) UpdateGiftHint(ctx context.Context, request api.UpdateGiftHintRequestObject) (api.UpdateGiftHintResponseObject, error) {
	if request.Body == nil {
		return api.UpdateGiftHint400JSONResponse(errResp("EMPTY_BODY", "Richiesta non valida.")), nil
	}
	hintResp, err := h.store.UpdateGiftHint(ctx, request.ParticipantToken, request.Body.GiftHint)
	if err != nil {
		var vErr *store.ValidationError
		switch {
		case errors.As(err, &vErr):
			return api.UpdateGiftHint400JSONResponse(errResp(vErr.Code, vErr.Message)), nil
		case errors.Is(err, store.ErrNotFound):
			return api.UpdateGiftHint404JSONResponse(errResp("PARTICIPANT_NOT_FOUND", "Link segreto non trovato.")), nil
		default:
			h.logger.Error("update gift hint failed", "error", err)
			return nil, err
		}
	}
	return api.UpdateGiftHint200JSONResponse(hintResp), nil
}

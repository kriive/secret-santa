import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { components } from './schema';

export type CreateRoomRequest = components['schemas']['CreateRoomRequest'];
export type AddParticipantRequest = components['schemas']['AddParticipantRequest'];
export type UpdateGiftHintRequest = components['schemas']['UpdateGiftHintRequest'];
export type AdminRoomResponse = components['schemas']['AdminRoomResponse'];
export type AdminParticipant = components['schemas']['AdminParticipant'];
export type ParticipantViewResponse = components['schemas']['ParticipantViewResponse'];
export type GiftHintResponse = components['schemas']['GiftHintResponse'];
export type ErrorResponse = components['schemas']['ErrorResponse'];

export function extractApiError(err: unknown, fallback = 'Si è verificato un errore imprevisto.'): string {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as Partial<ErrorResponse> | null | undefined;
    if (body && typeof body.error === 'string' && body.error.trim().length > 0) {
      return body.error;
    }
    if (err.status === 0) {
      return 'Connessione al server non riuscita. Riprova tra poco.';
    }
    if (err.status === 404) {
      return 'Link non trovato o stanza inesistente.';
    }
  }
  return fallback;
}

@Injectable({ providedIn: 'root' })
export class SecretSantaApiService {
  private readonly http = inject(HttpClient);

  createRoom(body: CreateRoomRequest): Observable<AdminRoomResponse> {
    return this.http.post<AdminRoomResponse>('/api/v1/rooms', body);
  }

  getAdminRoom(adminToken: string): Observable<AdminRoomResponse> {
    return this.http.get<AdminRoomResponse>(`/api/v1/admin/rooms/${encodeURIComponent(adminToken)}`);
  }

  addParticipant(adminToken: string, body: AddParticipantRequest): Observable<AdminParticipant> {
    return this.http.post<AdminParticipant>(
      `/api/v1/admin/rooms/${encodeURIComponent(adminToken)}/participants`,
      body,
    );
  }

  removeParticipant(adminToken: string, participantId: string): Observable<void> {
    return this.http.delete<void>(
      `/api/v1/admin/rooms/${encodeURIComponent(adminToken)}/participants/${encodeURIComponent(participantId)}`,
    );
  }

  startDraw(adminToken: string): Observable<AdminRoomResponse> {
    return this.http.post<AdminRoomResponse>(
      `/api/v1/admin/rooms/${encodeURIComponent(adminToken)}/draw`,
      {},
    );
  }

  getParticipantView(participantToken: string): Observable<ParticipantViewResponse> {
    return this.http.get<ParticipantViewResponse>(
      `/api/v1/participants/${encodeURIComponent(participantToken)}`,
    );
  }

  updateGiftHint(participantToken: string, body: UpdateGiftHintRequest): Observable<GiftHintResponse> {
    return this.http.put<GiftHintResponse>(
      `/api/v1/participants/${encodeURIComponent(participantToken)}/hint`,
      body,
    );
  }
}

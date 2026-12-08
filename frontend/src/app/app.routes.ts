import { Routes } from '@angular/router';

import { AdminRoomPageComponent } from './pages/admin-room/admin-room-page.component';
import { CreateRoomPageComponent } from './pages/create-room/create-room-page.component';
import { NotFoundPageComponent } from './pages/not-found/not-found-page.component';
import { ParticipantPageComponent } from './pages/participant-view/participant-page.component';

export const routes: Routes = [
  {
    path: '',
    component: CreateRoomPageComponent,
    title: 'Crea Stanza — Babbo Segreto',
  },
  {
    path: 'admin/:adminToken',
    component: AdminRoomPageComponent,
    title: 'Gestione Stanza — Babbo Segreto',
  },
  {
    path: 's/:participantToken',
    component: ParticipantPageComponent,
    title: 'Il Tuo Abbinamento — Babbo Segreto',
  },
  {
    path: '**',
    component: NotFoundPageComponent,
    title: 'Pagina non trovata — Babbo Segreto',
  },
];

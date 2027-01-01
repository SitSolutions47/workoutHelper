import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router, Routes } from '@angular/router';
import { TrainingLog } from './services/training-log';

const loadEntryPage = () => import('./log-entry-page/log-entry-page').then((m) => m.LogEntryPage);

export const TRAINING_LOG_ROUTES: Routes = [
  {
    path: '',
    title: 'log',
    data: { mainPage: true },
    loadComponent: () => import('./log-page/log-page').then((m) => m.LogPage),
  },
  { path: 'new', title: 'logEntry', loadComponent: loadEntryPage },
  {
    path: ':id',
    title: 'logEntry',
    canActivate: [
      (route: ActivatedRouteSnapshot) =>
        inject(TrainingLog).find(route.params['id']) !== undefined ||
        inject(Router).parseUrl('/log'),
    ],
    loadComponent: loadEntryPage,
  },
];

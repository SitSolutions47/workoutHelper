import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { TimerSession } from './services/timer-session';
import { TimerStarter } from './services/timer-starter';

export const SOUND_TIMER_ROUTES: Routes = [
  {
    path: '',
    title: 'timer',
    loadComponent: () => import('./timer-setup/timer-setup').then((m) => m.TimerSetup),
  },
  {
    path: 'order',
    title: 'order',
    data: { kind: 'timers' },
    loadComponent: () => import('./order-page/order-page').then((m) => m.OrderPage),
  },
  {
    // Opened by the app icon's menu, see `shortcuts` in the web app manifests.
    path: 'last',
    title: 'run',
    canActivate: [
      () => {
        const session = inject(TimerSession);
        const starter = inject(TimerStarter);
        if (session.status() === 'idle') {
          starter.prepareLastTimer();
        }
        return inject(Router).parseUrl('/timer/run');
      },
    ],
    children: [],
  },
  {
    path: 'run',
    title: 'run',
    // A workout only starts from a tap in the setup screen (required for audio), e.g. not on reload.
    canActivate: [
      () => inject(TimerSession).status() !== 'idle' || inject(Router).parseUrl('/timer'),
    ],
    loadComponent: () => import('./timer-run/timer-run').then((m) => m.TimerRun),
  },
];

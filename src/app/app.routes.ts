import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { SHARE_PARAMETER, SYNC_PARAMETER } from './features/share/model/share-link';

/** Shared links point to the start page, so they work on any static file host. */
const openSharedLink: CanActivateFn = ({ fragment }) => {
  const page = fragment?.startsWith(SHARE_PARAMETER)
    ? '/import'
    : fragment?.startsWith(SYNC_PARAMETER)
      ? '/sync'
      : undefined;
  return page && fragment ? inject(Router).createUrlTree([page], { fragment }) : true;
};

/**
 * Route titles are translation keys, see `TranslatedTitleStrategy`. `mainPage` marks the start
 * pages of the app's main areas, which show the bottom navigation.
 */
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'home',
    data: { mainPage: true },
    canActivate: [openSharedLink],
    loadComponent: () => import('./features/home/home').then((m) => m.Home),
  },
  {
    path: 'timer',
    loadChildren: () =>
      import('./features/sound-timer/sound-timer.routes').then((m) => m.SOUND_TIMER_ROUTES),
  },
  {
    path: 'workouts',
    loadChildren: () =>
      import('./features/sound-timer/workout.routes').then((m) => m.WORKOUT_ROUTES),
  },
  {
    path: 'log',
    loadChildren: () =>
      import('./features/training-log/training-log.routes').then((m) => m.TRAINING_LOG_ROUTES),
  },
  {
    path: 'plan',
    title: 'plan',
    loadComponent: () =>
      import('./features/weekly-plan/plan-page/plan-page').then((m) => m.PlanPage),
  },
  {
    path: 'music',
    title: 'music',
    loadComponent: () => import('./features/music/music-page/music-page').then((m) => m.MusicPage),
  },
  {
    path: 'remote',
    title: 'remote',
    loadComponent: () =>
      import('./features/remote/remote-page/remote-page').then((m) => m.RemotePage),
  },
  {
    path: 'punches',
    title: 'punches',
    loadComponent: () =>
      import('./features/punch-counter/punches-page/punches-page').then((m) => m.PunchesPage),
  },
  {
    path: 'reaction',
    title: 'reaction',
    loadComponent: () =>
      import('./features/reaction-test/reaction-page/reaction-page').then((m) => m.ReactionPage),
  },
  {
    path: 'settings',
    title: 'settings',
    data: { mainPage: true },
    loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
  },
  {
    path: 'backup',
    title: 'backup',
    loadComponent: () =>
      import('./features/backup/backup-page/backup-page').then((m) => m.BackupPage),
  },
  {
    path: 'sounds',
    title: 'sounds',
    loadComponent: () =>
      import('./features/sound-timer/own-sounds-page/own-sounds-page').then((m) => m.OwnSoundsPage),
  },
  {
    path: 'import',
    title: 'import',
    loadComponent: () =>
      import('./features/share/import-page/import-page').then((m) => m.ImportPage),
  },
  {
    path: 'sync',
    title: 'sync',
    loadComponent: () =>
      import('./features/device-sync/sync-page/sync-page').then((m) => m.SyncPage),
  },
  {
    path: 'listen',
    title: 'listener',
    loadComponent: () =>
      import('./features/active-listener/active-listener').then((m) => m.ActiveListener),
  },
  {
    path: 'listen/log',
    title: 'workoutLog',
    loadComponent: () =>
      import('./features/workout-log/workout-log-page/workout-log-page').then(
        (m) => m.WorkoutLogPage,
      ),
  },
  { path: '**', redirectTo: '' },
];

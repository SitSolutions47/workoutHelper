import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, Router, Routes } from '@angular/router';
import { Workouts } from './services/workouts';

/** Workouts and their parts can be deleted while their address is still in the history. */
function exists(route: ActivatedRouteSnapshot) {
  const workout = inject(Workouts).find(route.params['id']);
  const stepId: unknown = route.params['stepId'];
  return (
    (workout && (stepId === undefined || workout.steps.some((step) => step.id === stepId))) ||
    inject(Router).parseUrl('/workouts')
  );
}

export const WORKOUT_ROUTES: Routes = [
  {
    path: '',
    title: 'workouts',
    data: { mainPage: true },
    loadComponent: () => import('./workouts-page/workouts-page').then((m) => m.WorkoutsPage),
  },
  {
    path: 'order',
    title: 'order',
    data: { kind: 'workouts' },
    loadComponent: () => import('./order-page/order-page').then((m) => m.OrderPage),
  },
  {
    path: 'templates',
    title: 'templates',
    loadComponent: () => import('./templates-page/templates-page').then((m) => m.TemplatesPage),
  },
  {
    path: ':id',
    title: 'workout',
    canActivate: [exists],
    loadComponent: () => import('./workout-editor/workout-editor').then((m) => m.WorkoutEditor),
  },
  {
    path: ':id/steps/:stepId',
    title: 'workoutStep',
    canActivate: [exists],
    loadComponent: () => import('./step-editor/step-editor').then((m) => m.StepEditor),
  },
];

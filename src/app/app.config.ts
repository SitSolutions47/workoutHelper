import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import {
  PreloadAllModules,
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withNavigationErrorHandler,
  withPreloading,
} from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { I18n } from './core/i18n/i18n';
import { TranslatedTitleStrategy } from './core/i18n/translated-title-strategy';
import { reloadOnMissingPage } from './core/navigation/reload-on-missing-page';
import { Theme } from './core/theme/theme';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    // Loads the other pages in the background, so opening one doesn't wait for the network.
    provideRouter(
      routes,
      withComponentInputBinding(),
      withPreloading(PreloadAllModules),
      withNavigationErrorHandler(reloadOnMissingPage),
    ),
    // Stores the app and its sounds on the device: starts are instant and work offline.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:5000',
    }),
    { provide: TitleStrategy, useClass: TranslatedTitleStrategy },
    // Apply the stored language and theme to the document before the first page renders.
    provideAppInitializer(() => {
      inject(I18n);
      inject(Theme);
    }),
  ],
};

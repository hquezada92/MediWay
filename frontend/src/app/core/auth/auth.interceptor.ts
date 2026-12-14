import { HttpErrorResponse, HttpHandlerFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/**
 * Attaches the Bearer token to API calls and transparently refreshes once on 401,
 * retrying the original request. Auth endpoints are excluded to avoid refresh loops.
 */
export const authInterceptor = (req: HttpRequest<unknown>, next: HttpHandlerFn) => {
  const auth = inject(AuthService);
  const isAuthEndpoint = req.url.includes('/api/v1/auth/');

  let request = req;
  const token = auth.accessToken;
  if (token && !isAuthEndpoint) {
    request = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(request).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && !isAuthEndpoint && auth.refreshToken) {
        return auth.refresh().pipe(
          switchMap((tokens) => {
            auth.handleLogin(tokens);
            const retry = req.clone({ setHeaders: { Authorization: `Bearer ${tokens.accessToken}` } });
            return next(retry);
          }),
          catchError(() => {
            auth.clear();
            return throwError(() => error);
          }),
        );
      }
      return throwError(() => error);
    }),
  );
};

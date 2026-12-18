// All API errors serialize to { error: { code, message } }.
export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message = 'Bad request', code = 'BAD_REQUEST', details) =>
  new AppError(400, code, message, details);
export const unauthorized = (message = 'Authentication required', code = 'UNAUTHORIZED') =>
  new AppError(401, code, message);
export const forbidden = (message = 'Forbidden', code = 'FORBIDDEN') => new AppError(403, code, message);
export const notFound = (message = 'Not found', code = 'NOT_FOUND') => new AppError(404, code, message);
export const conflict = (message = 'Conflict', code = 'CONFLICT') => new AppError(409, code, message);
export const tooMany = (message = 'Too many attempts', code = 'RATE_LIMITED') => new AppError(429, code, message);
export const unavailable = (message = 'Service unavailable', code = 'SERVICE_UNAVAILABLE') => new AppError(503, code, message);

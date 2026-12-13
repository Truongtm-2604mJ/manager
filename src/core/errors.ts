export class AppError extends Error {
  readonly code: string;
  readonly data?: Record<string, unknown>;

  constructor(code: string, message?: string, data?: Record<string, unknown>) {
    super(message ?? code);
    this.name = 'AppError';
    this.code = code;
    this.data = data;
  }
}

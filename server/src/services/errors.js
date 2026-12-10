export class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function validationError(message, field = null, details = null) {
  return new AppError(400, 'VALIDATION_ERROR', message, field ? { field, ...(details || {}) } : details);
}

export function unauthenticatedError(message = '未登录或会话已失效') {
  return new AppError(401, 'UNAUTHENTICATED', message);
}

export function forbiddenError(message = '无权限执行此操作') {
  return new AppError(403, 'FORBIDDEN', message);
}

export function notFoundError(message = '目标资源不存在') {
  return new AppError(404, 'NOT_FOUND', message);
}

export function conflictError(message, details = null) {
  return new AppError(409, 'CONFLICT', message, details);
}

export function rateLimitError(message = '请求过于频繁，请稍后再试') {
  return new AppError(429, 'RATE_LIMITED', message);
}

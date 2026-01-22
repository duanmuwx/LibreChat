/**
 * Custom error classes for code execution
 */

class CodeExecutionError extends Error {
  constructor(message, code = 'EXECUTION_ERROR', details = {}) {
    super(message);
    this.name = 'CodeExecutionError';
    this.code = code;
    this.details = details;
    this.isOperational = true; // Distinguishes operational errors from programmer errors
  }
}

class TimeoutError extends CodeExecutionError {
  constructor(message = 'Code execution timeout', details = {}) {
    super(message, 'TIMEOUT', details);
    this.name = 'TimeoutError';
  }
}

class BackendUnavailableError extends CodeExecutionError {
  constructor(message = 'Code execution backend unavailable', details = {}) {
    super(message, 'BACKEND_UNAVAILABLE', details);
    this.name = 'BackendUnavailableError';
  }
}

class ThrottlingError extends CodeExecutionError {
  constructor(message = 'Too many concurrent executions', details = {}) {
    super(message, 'THROTTLED', details);
    this.name = 'ThrottlingError';
  }
}

class FileNotFoundError extends CodeExecutionError {
  constructor(message = 'File not found', details = {}) {
    super(message, 'FILE_NOT_FOUND', details);
    this.name = 'FileNotFoundError';
  }
}

class InvalidInputError extends CodeExecutionError {
  constructor(message = 'Invalid input', details = {}) {
    super(message, 'INVALID_INPUT', details);
    this.name = 'InvalidInputError';
  }
}

/**
 * Map Lambda/backend errors to user-friendly messages
 */
function mapErrorToUserMessage(error) {
  if (error instanceof TimeoutError) {
    return 'Code execution exceeded the time limit (5 minutes). Try simplifying your code or processing less data.';
  }

  if (error instanceof ThrottlingError) {
    return 'Too many code executions are running. Please wait a moment and try again.';
  }

  if (error instanceof BackendUnavailableError) {
    return 'Code execution service is temporarily unavailable. Please try again in a few moments.';
  }

  if (error instanceof FileNotFoundError) {
    return 'One or more input files could not be found. Please re-upload the files and try again.';
  }

  if (error instanceof InvalidInputError) {
    return `Invalid input: ${error.message}`;
  }

  // Check for specific error messages
  if (error.message?.includes('TIMEOUT')) {
    return 'Code execution timeout. Please try again with simpler code.';
  }

  if (error.message?.includes('THROTTLED') || error.message?.includes('TooManyRequests')) {
    return 'Too many requests. Please wait a moment and try again.';
  }

  if (error.message?.includes('MEMORY')) {
    return 'Code execution ran out of memory. Try processing less data or using more efficient algorithms.';
  }

  // Generic error
  return `Code execution failed: ${error.message || 'Unknown error'}`;
}

/**
 * Classify error for retry logic
 */
function isRetriableError(error) {
  // Retriable errors
  const retriableCodes = [
    'THROTTLED',
    'BACKEND_UNAVAILABLE',
    'ServiceException',
    'TooManyRequestsException',
    'RequestTimeout',
  ];

  if (error.code && retriableCodes.includes(error.code)) {
    return true;
  }

  if (error.name && retriableCodes.includes(error.name)) {
    return true;
  }

  if (error.message) {
    const retriableMessages = ['throttl', 'timeout', 'unavailable', 'temporarily'];
    return retriableMessages.some(msg => error.message.toLowerCase().includes(msg));
  }

  return false;
}

module.exports = {
  CodeExecutionError,
  TimeoutError,
  BackendUnavailableError,
  ThrottlingError,
  FileNotFoundError,
  InvalidInputError,
  mapErrorToUserMessage,
  isRetriableError,
};

const {
  CodeExecutionError,
  TimeoutError,
  BackendUnavailableError,
  ThrottlingError,
  FileNotFoundError,
  InvalidInputError,
  mapErrorToUserMessage,
  isRetriableError,
} = require('../errors');

describe('Error Classes', () => {
  describe('CodeExecutionError', () => {
    it('should create error with message and code', () => {
      const error = new CodeExecutionError('Test error', 'TEST_CODE');

      expect(error.message).toBe('Test error');
      expect(error.code).toBe('TEST_CODE');
      expect(error.name).toBe('CodeExecutionError');
      expect(error.isOperational).toBe(true);
    });

    it('should include details', () => {
      const details = { userId: '123', sessionId: 'abc' };
      const error = new CodeExecutionError('Test', 'CODE', details);

      expect(error.details).toEqual(details);
    });

    it('should default to EXECUTION_ERROR code', () => {
      const error = new CodeExecutionError('Test');

      expect(error.code).toBe('EXECUTION_ERROR');
    });
  });

  describe('TimeoutError', () => {
    it('should create timeout error', () => {
      const error = new TimeoutError();

      expect(error.message).toBe('Code execution timeout');
      expect(error.code).toBe('TIMEOUT');
      expect(error.name).toBe('TimeoutError');
    });

    it('should accept custom message', () => {
      const error = new TimeoutError('Custom timeout');

      expect(error.message).toBe('Custom timeout');
    });
  });

  describe('BackendUnavailableError', () => {
    it('should create backend unavailable error', () => {
      const error = new BackendUnavailableError();

      expect(error.message).toBe('Code execution backend unavailable');
      expect(error.code).toBe('BACKEND_UNAVAILABLE');
      expect(error.name).toBe('BackendUnavailableError');
    });
  });

  describe('ThrottlingError', () => {
    it('should create throttling error', () => {
      const error = new ThrottlingError();

      expect(error.message).toBe('Too many concurrent executions');
      expect(error.code).toBe('THROTTLED');
      expect(error.name).toBe('ThrottlingError');
    });
  });

  describe('FileNotFoundError', () => {
    it('should create file not found error', () => {
      const error = new FileNotFoundError();

      expect(error.message).toBe('File not found');
      expect(error.code).toBe('FILE_NOT_FOUND');
      expect(error.name).toBe('FileNotFoundError');
    });
  });

  describe('InvalidInputError', () => {
    it('should create invalid input error', () => {
      const error = new InvalidInputError();

      expect(error.message).toBe('Invalid input');
      expect(error.code).toBe('INVALID_INPUT');
      expect(error.name).toBe('InvalidInputError');
    });
  });
});

describe('mapErrorToUserMessage', () => {
  it('should map TimeoutError to user-friendly message', () => {
    const error = new TimeoutError();
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('exceeded the time limit');
    expect(message).toContain('5 minutes');
  });

  it('should map ThrottlingError to user-friendly message', () => {
    const error = new ThrottlingError();
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('Too many code executions');
    expect(message).toContain('wait a moment');
  });

  it('should map BackendUnavailableError to user-friendly message', () => {
    const error = new BackendUnavailableError();
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('temporarily unavailable');
    expect(message).toContain('try again');
  });

  it('should map FileNotFoundError to user-friendly message', () => {
    const error = new FileNotFoundError();
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('files could not be found');
    expect(message).toContain('re-upload');
  });

  it('should map InvalidInputError to user-friendly message', () => {
    const error = new InvalidInputError('Missing code parameter');
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('Invalid input');
    expect(message).toContain('Missing code parameter');
  });

  it('should handle errors with TIMEOUT in message', () => {
    const error = new Error('Lambda TIMEOUT occurred');
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('timeout');
    expect(message).toContain('simpler code');
  });

  it('should handle errors with THROTTLED in message', () => {
    const error = new Error('Request THROTTLED');
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('Too many requests');
  });

  it('should handle errors with TooManyRequests in message', () => {
    const error = new Error('TooManyRequestsException');
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('Too many requests');
  });

  it('should handle errors with MEMORY in message', () => {
    const error = new Error('MEMORY limit exceeded');
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('ran out of memory');
    expect(message).toContain('less data');
  });

  it('should provide generic message for unknown errors', () => {
    const error = new Error('Something went wrong');
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('Code execution failed');
    expect(message).toContain('Something went wrong');
  });

  it('should handle errors without message', () => {
    const error = new Error();
    const message = mapErrorToUserMessage(error);

    expect(message).toContain('Unknown error');
  });
});

describe('isRetriableError', () => {
  it('should identify retriable error codes', () => {
    expect(isRetriableError({ code: 'THROTTLED' })).toBe(true);
    expect(isRetriableError({ code: 'BACKEND_UNAVAILABLE' })).toBe(true);
    expect(isRetriableError({ code: 'ServiceException' })).toBe(true);
    expect(isRetriableError({ code: 'TooManyRequestsException' })).toBe(true);
    expect(isRetriableError({ code: 'RequestTimeout' })).toBe(true);
  });

  it('should identify retriable error names', () => {
    expect(isRetriableError({ name: 'ThrottlingError' })).toBe(false);
    expect(isRetriableError({ name: 'ServiceException' })).toBe(true);
  });

  it('should identify retriable errors by message', () => {
    expect(isRetriableError({ message: 'Request throttled' })).toBe(true);
    expect(isRetriableError({ message: 'Connection timeout' })).toBe(true);
    expect(isRetriableError({ message: 'Service unavailable' })).toBe(true);
    expect(isRetriableError({ message: 'Temporarily down' })).toBe(true);
  });

  it('should identify non-retriable errors', () => {
    expect(isRetriableError(new TimeoutError())).toBe(false);
    expect(isRetriableError(new FileNotFoundError())).toBe(false);
    expect(isRetriableError(new InvalidInputError())).toBe(false);
    expect(isRetriableError({ code: 'INVALID_INPUT' })).toBe(false);
    expect(isRetriableError({ message: 'Syntax error' })).toBe(false);
  });

  it('should handle ThrottlingError correctly', () => {
    // ThrottlingError should be retriable by code
    const error = new ThrottlingError();
    expect(isRetriableError(error)).toBe(true);
  });

  it('should handle BackendUnavailableError correctly', () => {
    const error = new BackendUnavailableError();
    expect(isRetriableError(error)).toBe(true);
  });

  it('should handle errors without code, name, or message', () => {
    expect(isRetriableError({})).toBe(false);
  });
});

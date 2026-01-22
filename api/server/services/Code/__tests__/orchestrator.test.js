const { CodeExecutionOrchestrator, getOrchestrator, resetOrchestrator } = require('../orchestrator');
const { TimeoutError, BackendUnavailableError, ThrottlingError } = require('../errors');

// Mock adapters
jest.mock('../adapters', () => ({
  AdapterFactory: {
    createAdapter: jest.fn(),
  },
}));

const { AdapterFactory } = require('../adapters');

describe('CodeExecutionOrchestrator', () => {
  let mockAdapter;
  let orchestrator;

  beforeEach(() => {
    // Reset singleton
    resetOrchestrator();

    // Create mock adapter
    mockAdapter = {
      execute: jest.fn(),
      uploadFile: jest.fn(),
      downloadFile: jest.fn(),
      listFiles: jest.fn(),
      healthCheck: jest.fn(),
      getType: jest.fn(() => 'lambda'),
    };

    AdapterFactory.createAdapter.mockReturnValue(mockAdapter);

    // Set environment
    process.env.CODE_EXECUTION_BACKEND = 'lambda';

    orchestrator = new CodeExecutionOrchestrator();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('executeCode', () => {
    const mockParams = {
      code: 'print("hello")',
      language: 'python',
      sessionId: 'test-session',
      userId: 'user123',
    };

    it('should execute code successfully on first attempt', async () => {
      const mockResult = {
        stdout: 'hello\n',
        stderr: '',
        exitCode: 0,
        duration: 150,
      };

      mockAdapter.execute.mockResolvedValue(mockResult);

      const result = await orchestrator.executeCode(mockParams);

      expect(result).toEqual(mockResult);
      expect(mockAdapter.execute).toHaveBeenCalledTimes(1);
      expect(mockAdapter.execute).toHaveBeenCalledWith(mockParams);
    });

    it('should retry on retriable errors', async () => {
      const throttleError = new ThrottlingError('Too many requests');
      const successResult = { stdout: 'success', stderr: '', exitCode: 0 };

      mockAdapter.execute
        .mockRejectedValueOnce(throttleError)
        .mockRejectedValueOnce(throttleError)
        .mockResolvedValueOnce(successResult);

      const result = await orchestrator.executeCode(mockParams);

      expect(result).toEqual(successResult);
      expect(mockAdapter.execute).toHaveBeenCalledTimes(3);
    });

    it('should not retry on non-retriable errors', async () => {
      const timeoutError = new TimeoutError('Execution timeout');

      mockAdapter.execute.mockRejectedValue(timeoutError);

      await expect(orchestrator.executeCode(mockParams)).rejects.toThrow(TimeoutError);
      expect(mockAdapter.execute).toHaveBeenCalledTimes(1);
    });

    it('should fail after max retries', async () => {
      const throttleError = new ThrottlingError('Too many requests');

      mockAdapter.execute.mockRejectedValue(throttleError);

      await expect(orchestrator.executeCode(mockParams)).rejects.toThrow(ThrottlingError);
      expect(mockAdapter.execute).toHaveBeenCalledTimes(3);
    });

    it('should use exponential backoff between retries', async () => {
      const throttleError = new ThrottlingError('Too many requests');
      const successResult = { stdout: 'success', stderr: '', exitCode: 0 };

      mockAdapter.execute
        .mockRejectedValueOnce(throttleError)
        .mockRejectedValueOnce(throttleError)
        .mockResolvedValueOnce(successResult);

      const startTime = Date.now();
      await orchestrator.executeCode(mockParams);
      const duration = Date.now() - startTime;

      // Should have delays: 1s + 2s = 3s minimum
      expect(duration).toBeGreaterThanOrEqual(3000);
      expect(mockAdapter.execute).toHaveBeenCalledTimes(3);
    });
  });

  describe('uploadFile', () => {
    const mockParams = {
      stream: 'mock-stream',
      filename: 'test.txt',
      userId: 'user123',
      sessionId: 'test-session',
    };

    it('should upload file successfully', async () => {
      const fileIdentifier = 'test-session/file-123';
      mockAdapter.uploadFile.mockResolvedValue(fileIdentifier);

      const result = await orchestrator.uploadFile(mockParams);

      expect(result).toBe(fileIdentifier);
      expect(mockAdapter.uploadFile).toHaveBeenCalledTimes(1);
    });

    it('should retry on retriable errors', async () => {
      const error = new BackendUnavailableError('S3 unavailable');
      const fileIdentifier = 'test-session/file-123';

      mockAdapter.uploadFile
        .mockRejectedValueOnce(error)
        .mockResolvedValueOnce(fileIdentifier);

      const result = await orchestrator.uploadFile(mockParams);

      expect(result).toBe(fileIdentifier);
      expect(mockAdapter.uploadFile).toHaveBeenCalledTimes(2);
    });

    it('should fail after max retries', async () => {
      const error = new BackendUnavailableError('S3 unavailable');

      mockAdapter.uploadFile.mockRejectedValue(error);

      await expect(orchestrator.uploadFile(mockParams)).rejects.toThrow(BackendUnavailableError);
      expect(mockAdapter.uploadFile).toHaveBeenCalledTimes(3);
    });
  });

  describe('downloadFile', () => {
    it('should download file successfully', async () => {
      const mockStream = 'mock-stream';
      mockAdapter.downloadFile.mockResolvedValue(mockStream);

      const result = await orchestrator.downloadFile('file-123', 'api-key');

      expect(result).toBe(mockStream);
      expect(mockAdapter.downloadFile).toHaveBeenCalledWith('file-123', 'api-key');
    });

    it('should try fallback on error when configured', async () => {
      // Create orchestrator with fallback
      process.env.CODE_EXECUTION_BACKEND = 'both';
      const orchestratorWithFallback = new CodeExecutionOrchestrator();

      const primaryError = new Error('Primary failed');
      const fallbackStream = 'fallback-stream';

      mockAdapter.downloadFile
        .mockRejectedValueOnce(primaryError)
        .mockResolvedValueOnce(fallbackStream);

      const result = await orchestratorWithFallback.downloadFile('file-123', 'api-key');

      expect(result).toBe(fallbackStream);
      expect(mockAdapter.downloadFile).toHaveBeenCalledTimes(2);
    });
  });

  describe('listFiles', () => {
    it('should list files successfully', async () => {
      const mockFiles = [{ name: 'file1.txt' }, { name: 'file2.py' }];
      mockAdapter.listFiles.mockResolvedValue(mockFiles);

      const result = await orchestrator.listFiles('session-123', 'api-key');

      expect(result).toEqual(mockFiles);
      expect(mockAdapter.listFiles).toHaveBeenCalledWith('session-123', 'api-key');
    });

    it('should return empty array on error', async () => {
      mockAdapter.listFiles.mockRejectedValue(new Error('Failed'));

      const result = await orchestrator.listFiles('session-123', 'api-key');

      expect(result).toEqual([]);
    });
  });

  describe('healthCheck', () => {
    it('should return primary health check', async () => {
      const mockHealth = { status: 'healthy', latency: 50 };
      mockAdapter.healthCheck.mockResolvedValue(mockHealth);

      const result = await orchestrator.healthCheck();

      expect(result).toEqual(mockHealth);
    });

    it('should return both primary and fallback health when configured', async () => {
      process.env.CODE_EXECUTION_BACKEND = 'both';
      const orchestratorWithFallback = new CodeExecutionOrchestrator();

      const primaryHealth = { status: 'healthy' };
      const fallbackHealth = { status: 'degraded' };

      mockAdapter.healthCheck
        .mockResolvedValueOnce(primaryHealth)
        .mockResolvedValueOnce(fallbackHealth);

      const result = await orchestratorWithFallback.healthCheck();

      expect(result).toEqual({
        primary: primaryHealth,
        fallback: fallbackHealth,
      });
    });
  });

  describe('getOrchestrator singleton', () => {
    it('should return same instance on multiple calls', () => {
      const instance1 = getOrchestrator();
      const instance2 = getOrchestrator();

      expect(instance1).toBe(instance2);
    });

    it('should create new instance after reset', () => {
      const instance1 = getOrchestrator();
      resetOrchestrator();
      const instance2 = getOrchestrator();

      expect(instance1).not.toBe(instance2);
    });
  });

  describe('getBackendType', () => {
    it('should return configured backend type', () => {
      expect(orchestrator.getBackendType()).toBe('lambda');
    });
  });

  describe('getAdapter', () => {
    it('should return primary adapter', () => {
      expect(orchestrator.getAdapter()).toBe(mockAdapter);
    });
  });
});

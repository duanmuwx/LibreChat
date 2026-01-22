const { LambdaAdapter } = require('../adapters/lambda');
const { invokeLambda } = require('~/server/services/Lambda/invoke');
const { initializeS3 } = require('~/server/services/Files/S3');
const { TimeoutError, FileNotFoundError } = require('../errors');

// Mock dependencies
jest.mock('~/server/services/Lambda/invoke');
jest.mock('~/server/services/Files/S3');

// Mock AWS SDK
const mockS3Client = {
  send: jest.fn(),
};

const mockGetObjectCommand = jest.fn();
const mockPutObjectCommand = jest.fn();
const mockListObjectsV2Command = jest.fn();
const mockHeadObjectCommand = jest.fn();

jest.mock('@aws-sdk/client-s3', () => ({
  GetObjectCommand: mockGetObjectCommand,
  PutObjectCommand: mockPutObjectCommand,
  ListObjectsV2Command: mockListObjectsV2Command,
  HeadObjectCommand: mockHeadObjectCommand,
}));

describe('LambdaAdapter', () => {
  let adapter;

  beforeEach(() => {
    initializeS3.mockReturnValue(mockS3Client);
    adapter = new LambdaAdapter();
    jest.clearAllMocks();
  });

  describe('execute', () => {
    const mockParams = {
      code: 'print("test")',
      language: 'python',
      sessionId: 'session-123',
      userId: 'user-456',
      files: [],
      timeout: 30000,
    };

    it('should execute code successfully', async () => {
      const mockLambdaResult = {
        stdout: 'test\n',
        stderr: '',
        exit_code: 0,
        execution_time: 0.15,
        output_files: [],
      };

      invokeLambda.mockResolvedValue(mockLambdaResult);

      const result = await adapter.execute(mockParams);

      expect(result).toEqual({
        stdout: 'test\n',
        stderr: '',
        exitCode: 0,
        duration: 150,
        files: [],
        sessionId: 'session-123',
      });

      expect(invokeLambda).toHaveBeenCalledWith({
        code: mockParams.code,
        language: mockParams.language,
        sessionId: mockParams.sessionId,
        files: mockParams.files,
        timeout: mockParams.timeout,
        env: undefined,
        userId: mockParams.userId,
      });
    });

    it('should handle execution with output files', async () => {
      const mockLambdaResult = {
        stdout: 'Generated plot\n',
        stderr: '',
        exit_code: 0,
        execution_time: 0.5,
        output_files: ['plot.png', 'data.csv'],
      };

      invokeLambda.mockResolvedValue(mockLambdaResult);

      const result = await adapter.execute(mockParams);

      expect(result.files).toEqual(['plot.png', 'data.csv']);
      expect(result.exitCode).toBe(0);
    });

    it('should handle execution errors', async () => {
      const mockLambdaResult = {
        stdout: '',
        stderr: 'SyntaxError: invalid syntax\n',
        exit_code: 1,
        execution_time: 0.05,
        output_files: [],
      };

      invokeLambda.mockResolvedValue(mockLambdaResult);

      const result = await adapter.execute(mockParams);

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain('SyntaxError');
    });

    it('should handle Lambda invocation failures', async () => {
      const error = new Error('Lambda invocation failed');
      invokeLambda.mockRejectedValue(error);

      await expect(adapter.execute(mockParams)).rejects.toThrow('Lambda invocation failed');
    });
  });

  describe('uploadFile', () => {
    const mockParams = {
      stream: Buffer.from('test data'),
      filename: 'test.txt',
      userId: 'user-123',
      sessionId: 'session-456',
    };

    it('should upload file to S3 successfully', async () => {
      mockS3Client.send.mockResolvedValue({});

      const result = await adapter.uploadFile(mockParams);

      expect(result).toMatch(/^session-456\/[a-f0-9-]+$/);
      expect(mockS3Client.send).toHaveBeenCalled();
      expect(mockPutObjectCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          Bucket: expect.any(String),
          Key: expect.stringMatching(/^sessions\/session-456\/inputs\/[a-f0-9-]+$/),
        })
      );
    });

    it('should handle S3 upload failures', async () => {
      const error = new Error('S3 upload failed');
      mockS3Client.send.mockRejectedValue(error);

      await expect(adapter.uploadFile(mockParams)).rejects.toThrow('S3 upload failed');
    });

    it('should generate unique file IDs', async () => {
      mockS3Client.send.mockResolvedValue({});

      const result1 = await adapter.uploadFile(mockParams);
      const result2 = await adapter.uploadFile(mockParams);

      expect(result1).not.toBe(result2);
    });
  });

  describe('downloadFile', () => {
    it('should download file from S3 successfully', async () => {
      const mockStream = { transformToWebStream: () => 'mock-stream' };
      mockS3Client.send.mockResolvedValue({ Body: mockStream });

      const result = await adapter.downloadFile('session-123/file-456');

      expect(result).toBe('mock-stream');
      expect(mockGetObjectCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          Bucket: expect.any(String),
          Key: expect.stringMatching(/session-123\/file-456/),
        })
      );
    });

    it('should throw FileNotFoundError when file does not exist', async () => {
      const error = new Error('NoSuchKey');
      error.name = 'NoSuchKey';
      mockS3Client.send.mockRejectedValue(error);

      await expect(adapter.downloadFile('session-123/missing-file')).rejects.toThrow(FileNotFoundError);
    });

    it('should handle file identifier with query params', async () => {
      const mockStream = { transformToWebStream: () => 'mock-stream' };
      mockS3Client.send.mockResolvedValue({ Body: mockStream });

      await adapter.downloadFile('session-123/file-456?param=value');

      expect(mockGetObjectCommand).toHaveBeenCalledWith(
        expect.objectContaining({
          Key: expect.stringMatching(/session-123\/file-456/),
        })
      );
    });
  });

  describe('listFiles', () => {
    it('should list files in session', async () => {
      mockS3Client.send.mockResolvedValue({
        Contents: [
          { Key: 'sessions/session-123/inputs/file1.txt', Size: 100 },
          { Key: 'sessions/session-123/outputs/file2.png', Size: 5000 },
        ],
      });

      const result = await adapter.listFiles('session-123');

      expect(result).toEqual([
        { name: 'sessions/session-123/inputs/file1.txt', size: 100 },
        { name: 'sessions/session-123/outputs/file2.png', size: 5000 },
      ]);

      expect(mockListObjectsV2Command).toHaveBeenCalledWith(
        expect.objectContaining({
          Prefix: 'sessions/session-123/',
        })
      );
    });

    it('should return empty array when no files exist', async () => {
      mockS3Client.send.mockResolvedValue({ Contents: [] });

      const result = await adapter.listFiles('session-123');

      expect(result).toEqual([]);
    });

    it('should handle S3 list failures', async () => {
      mockS3Client.send.mockRejectedValue(new Error('S3 list failed'));

      await expect(adapter.listFiles('session-123')).rejects.toThrow('S3 list failed');
    });
  });

  describe('getFileMetadata', () => {
    it('should get file metadata successfully', async () => {
      const mockMetadata = {
        ContentLength: 1024,
        LastModified: new Date('2024-01-15'),
        ContentType: 'text/plain',
      };

      mockS3Client.send.mockResolvedValue(mockMetadata);

      const result = await adapter.getFileMetadata('session-123/file-456');

      expect(result).toEqual({
        size: 1024,
        lastModified: expect.any(Date),
        contentType: 'text/plain',
      });
    });

    it('should return null when file does not exist', async () => {
      const error = new Error('NotFound');
      error.name = 'NotFound';
      mockS3Client.send.mockRejectedValue(error);

      const result = await adapter.getFileMetadata('session-123/missing');

      expect(result).toBeNull();
    });
  });

  describe('healthCheck', () => {
    it('should return healthy status', async () => {
      mockS3Client.send.mockResolvedValue({});

      const result = await adapter.healthCheck();

      expect(result).toEqual({
        status: 'healthy',
        backend: 'lambda',
        s3Connected: true,
      });
    });

    it('should return unhealthy when S3 is unreachable', async () => {
      mockS3Client.send.mockRejectedValue(new Error('Connection failed'));

      const result = await adapter.healthCheck();

      expect(result).toEqual({
        status: 'unhealthy',
        backend: 'lambda',
        s3Connected: false,
        error: 'Connection failed',
      });
    });
  });

  describe('getType', () => {
    it('should return lambda as type', () => {
      expect(adapter.getType()).toBe('lambda');
    });
  });
});

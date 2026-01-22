const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { logger } = require('@librechat/data-schemas');
const { invokeLambda, checkLambdaHealth } = require('~/server/services/Lambda');
const { getLambdaConfig } = require('~/server/services/Lambda/config');
const CodeExecutionAdapter = require('./base');

/**
 * AWS Lambda adapter for code execution
 * Uses Lambda for execution and S3 for file storage
 */
class LambdaAdapter extends CodeExecutionAdapter {
  constructor() {
    super();
    const config = getLambdaConfig();
    this.s3Client = new S3Client({ region: config.region });
    this.bucket = config.s3Bucket;
    this.functionName = config.functionName;
    this.timeout = config.timeout;
  }

  /**
   * Execute code via AWS Lambda
   */
  async execute({ code, language, files, sessionId, timeout, env, userId }) {
    try {
      const result = await invokeLambda({
        code,
        language,
        sessionId,
        files,
        timeout: timeout || this.timeout,
        env,
        userId,
      });

      if (!result.success) {
        throw new Error(result.error?.message || 'Code execution failed');
      }

      return {
        stdout: result.stdout || '',
        stderr: result.stderr || '',
        exitCode: result.exitCode || 0,
        duration: result.duration || 0,
        files: result.files || [],
        sessionId: result.session_id || sessionId,
      };
    } catch (error) {
      logger.error('[LambdaAdapter] Execution failed', {
        error: error.message,
        userId,
        sessionId,
      });
      throw error;
    }
  }

  /**
   * Upload file to S3 for Lambda execution
   */
  async uploadFile({ stream, filename, userId, sessionId }) {
    try {
      // Generate unique file ID
      const fileId = this.generateFileId();
      const key = `sessions/${sessionId}/inputs/${fileId}`;

      // Convert stream to buffer if needed
      const buffer = await this.streamToBuffer(stream);

      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        Metadata: {
          originalFilename: filename,
          userId: userId,
          uploadedAt: new Date().toISOString(),
        },
      });

      await this.s3Client.send(command);

      logger.info('[LambdaAdapter] File uploaded', {
        sessionId,
        fileId,
        filename,
        size: buffer.length,
      });

      // Return in same format as Code Interpreter API
      return `${sessionId}/${fileId}`;

    } catch (error) {
      logger.error('[LambdaAdapter] File upload failed', {
        error: error.message,
        filename,
        sessionId,
      });
      throw new Error(`Failed to upload file: ${error.message}`);
    }
  }

  /**
   * Download file from S3
   */
  async downloadFile(fileIdentifier, apiKey) {
    try {
      const [sessionId, fileId] = fileIdentifier.split('/');

      // Try outputs first, then inputs
      const possibleKeys = [
        `sessions/${sessionId}/outputs/${fileId}`,
        `sessions/${sessionId}/inputs/${fileId}`,
      ];

      for (const key of possibleKeys) {
        try {
          const command = new GetObjectCommand({
            Bucket: this.bucket,
            Key: key,
          });

          const response = await this.s3Client.send(command);

          // Return in Axios-compatible format for backward compatibility
          return {
            data: response.Body,
            headers: {
              'content-type': response.ContentType || 'application/octet-stream',
              'content-length': response.ContentLength,
            },
          };
        } catch (error) {
          if (error.name !== 'NoSuchKey') {
            throw error;
          }
          // Try next key
        }
      }

      throw new Error(`File not found: ${fileIdentifier}`);

    } catch (error) {
      logger.error('[LambdaAdapter] File download failed', {
        error: error.message,
        fileIdentifier,
      });
      throw error;
    }
  }

  /**
   * List files in a session
   */
  async listFiles(sessionId) {
    try {
      const command = new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: `sessions/${sessionId}/`,
      });

      const response = await this.s3Client.send(command);

      return (response.Contents || []).map(obj => ({
        name: obj.Key,
        lastModified: obj.LastModified.toISOString(),
        size: obj.Size,
      }));

    } catch (error) {
      logger.error('[LambdaAdapter] List files failed', {
        error: error.message,
        sessionId,
      });
      return [];
    }
  }

  /**
   * Check if a file exists in S3
   */
  async fileExists(sessionId, fileId) {
    try {
      const key = `sessions/${sessionId}/inputs/${fileId}`;
      const command = new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
      });

      await this.s3Client.send(command);
      return true;
    } catch (error) {
      if (error.name === 'NotFound' || error.name === 'NoSuchKey') {
        return false;
      }
      throw error;
    }
  }

  /**
   * Get file metadata from S3
   */
  async getFileMetadata(fileIdentifier) {
    try {
      const [sessionId, fileId] = fileIdentifier.split('/');
      const key = `sessions/${sessionId}/inputs/${fileId}`;

      const command = new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
      });

      const response = await this.s3Client.send(command);

      return {
        lastModified: response.LastModified?.toISOString(),
        size: response.ContentLength,
        metadata: response.Metadata,
      };

    } catch (error) {
      if (error.name === 'NotFound' || error.name === 'NoSuchKey') {
        return null;
      }
      throw error;
    }
  }

  /**
   * Health check
   */
  async healthCheck() {
    return await checkLambdaHealth();
  }

  /**
   * Get backend type
   */
  getType() {
    return 'lambda';
  }

  /**
   * Helper: Generate unique file ID (21 chars, cryptographically secure)
   */
  generateFileId() {
    const crypto = require('crypto');
    // Generate 16 random bytes and convert to base64url format (URL-safe)
    // Then take first 21 characters to match expected format
    return crypto.randomBytes(16).toString('base64url').substring(0, 21);
  }

  /**
   * Helper: Convert stream to buffer
   */
  async streamToBuffer(stream) {
    // If already a buffer, return it
    if (Buffer.isBuffer(stream)) {
      return stream;
    }

    // If it's a readable stream, collect chunks
    if (stream && typeof stream.pipe === 'function') {
      const chunks = [];
      try {
        for await (const chunk of stream) {
          chunks.push(chunk);
        }
        return Buffer.concat(chunks);
      } finally {
        // Ensure stream is properly closed even on error
        if (stream.destroy && typeof stream.destroy === 'function') {
          stream.destroy();
        }
      }
    }

    // Otherwise, assume it's already buffer-like
    return Buffer.from(stream);
  }
}

module.exports = LambdaAdapter;

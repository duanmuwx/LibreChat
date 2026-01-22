const axios = require('axios');
const FormData = require('form-data');
const { getCodeBaseURL } = require('@librechat/agents');
const { createAxiosInstance, logAxiosError } = require('@librechat/api');
const { logger } = require('@librechat/data-schemas');
const CodeExecutionAdapter = require('./base');

/**
 * External Code Interpreter API adapter (legacy/fallback)
 * Wraps existing Code Interpreter API in adapter interface
 */
class ExternalAdapter extends CodeExecutionAdapter {
  constructor() {
    super();
    this.baseURL = getCodeBaseURL();
    this.httpClient = createAxiosInstance();
  }

  /**
   * Execute code via external API
   * Note: This delegates to the @librechat/agents package
   */
  async execute({ code, language, files, sessionId, timeout, env, userId }) {
    // This adapter doesn't directly execute code
    // It's used for file upload/download only
    // Actual execution is handled by @librechat/agents createCodeExecutionTool
    throw new Error('Direct execution not supported by ExternalAdapter. Use createCodeExecutionTool from @librechat/agents');
  }

  /**
   * Upload file to external Code Interpreter API
   */
  async uploadFile({ stream, filename, userId, sessionId, apiKey }) {
    try {
      const form = new FormData();
      if (sessionId) {
        form.append('entity_id', sessionId);
      }
      form.append('file', stream, filename);

      const options = {
        headers: {
          ...form.getHeaders(),
          'Content-Type': 'multipart/form-data',
          'User-Agent': 'LibreChat/1.0',
          'User-Id': userId,
          'X-API-Key': apiKey,
        },
        maxContentLength: 150 * 1024 * 1024, // 150MB
        maxBodyLength: 150 * 1024 * 1024,
      };

      const response = await this.httpClient.post(`${this.baseURL}/upload`, form, options);

      const result = response.data;
      if (result.message !== 'success') {
        throw new Error(`Upload failed: ${result.message}`);
      }

      const fileIdentifier = `${result.session_id}/${result.files[0].fileId}`;
      if (sessionId) {
        return `${fileIdentifier}?entity_id=${sessionId}`;
      }

      return fileIdentifier;

    } catch (error) {
      logger.error('[ExternalAdapter] File upload failed', {
        error: error.message,
        filename,
      });
      throw new Error(
        logAxiosError({
          message: `Error uploading file: ${error.message}`,
          error,
        }),
      );
    }
  }

  /**
   * Download file from external Code Interpreter API
   */
  async downloadFile(fileIdentifier, apiKey) {
    try {
      const options = {
        method: 'get',
        url: `${this.baseURL}/download/${fileIdentifier}`,
        responseType: 'stream',
        headers: {
          'User-Agent': 'LibreChat/1.0',
          'X-API-Key': apiKey,
        },
        timeout: 15000,
      };

      const response = await this.httpClient(options);
      return response;

    } catch (error) {
      throw new Error(
        logAxiosError({
          message: `Error downloading file: ${error.message}`,
          error,
        }),
      );
    }
  }

  /**
   * List files in a session (external API)
   */
  async listFiles(sessionId, apiKey) {
    try {
      const response = await this.httpClient({
        method: 'get',
        url: `${this.baseURL}/files/${sessionId}`,
        params: { detail: 'summary' },
        headers: {
          'User-Agent': 'LibreChat/1.0',
          'X-API-Key': apiKey,
        },
        timeout: 5000,
      });

      return response.data || [];

    } catch (error) {
      logger.error('[ExternalAdapter] List files failed', {
        error: error.message,
        sessionId,
      });
      return [];
    }
  }

  /**
   * Health check for external API
   */
  async healthCheck() {
    try {
      const response = await this.httpClient.get(`${this.baseURL}/health`, {
        timeout: 5000,
      });

      return {
        healthy: response.status === 200,
        message: 'External Code Interpreter API is healthy',
      };
    } catch (error) {
      return {
        healthy: false,
        message: `External API health check failed: ${error.message}`,
      };
    }
  }

  /**
   * Get backend type
   */
  getType() {
    return 'external';
  }
}

module.exports = ExternalAdapter;

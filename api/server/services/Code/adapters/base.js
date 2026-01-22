/**
 * Base adapter interface for code execution backends
 * All concrete adapters must implement these methods
 */

class CodeExecutionAdapter {
  /**
   * Execute code in the backend
   *
   * @param {Object} params
   * @param {string} params.code - Code to execute
   * @param {string} params.language - Programming language
   * @param {Array} params.files - Input files
   * @param {string} params.sessionId - Session identifier
   * @param {number} params.timeout - Execution timeout in ms
   * @param {Object} params.env - Environment variables
   * @param {string} params.userId - User identifier
   * @returns {Promise<Object>} Execution result
   */
  async execute({ code, language, files, sessionId, timeout, env, userId }) {
    throw new Error('execute() must be implemented by subclass');
  }

  /**
   * Upload a file to the execution environment
   *
   * @param {Object} params
   * @param {Buffer|Stream} params.stream - File content
   * @param {string} params.filename - Original filename
   * @param {string} params.userId - User identifier
   * @param {string} params.sessionId - Session identifier
   * @returns {Promise<string>} File identifier (format: sessionId/fileId)
   */
  async uploadFile({ stream, filename, userId, sessionId }) {
    throw new Error('uploadFile() must be implemented by subclass');
  }

  /**
   * Download a file from the execution environment
   *
   * @param {string} fileIdentifier - File identifier (sessionId/fileId)
   * @param {string} apiKey - API key for authentication
   * @returns {Promise<Stream>} File stream
   */
  async downloadFile(fileIdentifier, apiKey) {
    throw new Error('downloadFile() must be implemented by subclass');
  }

  /**
   * List files in a session
   *
   * @param {string} sessionId - Session identifier
   * @returns {Promise<Array>} List of files
   */
  async listFiles(sessionId) {
    throw new Error('listFiles() must be implemented by subclass');
  }

  /**
   * Check if backend is healthy
   *
   * @returns {Promise<Object>} Health status
   */
  async healthCheck() {
    throw new Error('healthCheck() must be implemented by subclass');
  }

  /**
   * Get backend type identifier
   *
   * @returns {string} Backend type
   */
  getType() {
    throw new Error('getType() must be implemented by subclass');
  }
}

module.exports = CodeExecutionAdapter;

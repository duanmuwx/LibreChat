const { logger } = require('@librechat/data-schemas');
const { AdapterFactory } = require('./adapters');
const { ExternalAdapter } = require('./adapters/external');
const { isRetriableError, BackendUnavailableError } = require('./errors');

/**
 * Code execution orchestrator
 * Coordinates between backends, handles retries, and manages fallback
 */
class CodeExecutionOrchestrator {
  constructor() {
    this.backendType = process.env.CODE_EXECUTION_BACKEND || 'lambda';
    this.primaryAdapter = AdapterFactory.createAdapter(this.backendType);
    this.fallbackAdapter = null;

    // If backend is 'both', set up fallback
    if (this.backendType === 'both') {
      this.fallbackAdapter = new ExternalAdapter();
    }

    this.maxRetries = 3;
    this.retryDelay = 1000; // 1 second base delay
  }

  /**
   * Execute code with retry logic and fallback
   */
  async executeCode({ code, language, files, sessionId, timeout, env, userId }) {
    let lastError;

    // Try primary backend with retries
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        logger.info('[Orchestrator] Executing code', {
          backend: this.primaryAdapter.getType(),
          attempt,
          userId,
          sessionId,
        });

        const result = await this.primaryAdapter.execute({
          code,
          language,
          files,
          sessionId,
          timeout,
          env,
          userId,
        });

        return result;

      } catch (error) {
        lastError = error;

        logger.warn('[Orchestrator] Execution failed', {
          backend: this.primaryAdapter.getType(),
          attempt,
          error: error.message,
          retriable: isRetriableError(error),
        });

        // If not retriable, don't retry
        if (!isRetriableError(error)) {
          break;
        }

        // If last attempt, don't wait
        if (attempt < this.maxRetries) {
          const delay = this.retryDelay * Math.pow(2, attempt - 1); // Exponential backoff
          await this.sleep(delay);
        }
      }
    }

    // Try fallback if configured
    if (this.fallbackAdapter) {
      try {
        logger.info('[Orchestrator] Trying fallback backend', {
          fallback: this.fallbackAdapter.getType(),
          userId,
          sessionId,
        });

        // Note: External adapter doesn't support direct execution
        // This would need to be handled differently in production
        throw new BackendUnavailableError('Fallback to external API not yet implemented for execution');

      } catch (fallbackError) {
        logger.error('[Orchestrator] Fallback failed', {
          error: fallbackError.message,
        });
      }
    }

    // All attempts failed
    throw lastError;
  }

  /**
   * Upload file with retry logic
   */
  async uploadFile({ stream, filename, userId, sessionId, apiKey }) {
    let lastError;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        const result = await this.primaryAdapter.uploadFile({
          stream,
          filename,
          userId,
          sessionId,
          apiKey,
        });

        return result;

      } catch (error) {
        lastError = error;

        if (!isRetriableError(error) || attempt === this.maxRetries) {
          break;
        }

        const delay = this.retryDelay * Math.pow(2, attempt - 1);
        await this.sleep(delay);
      }
    }

    throw lastError;
  }

  /**
   * Download file with fallback
   */
  async downloadFile(fileIdentifier, apiKey) {
    try {
      return await this.primaryAdapter.downloadFile(fileIdentifier, apiKey);
    } catch (error) {
      // Try fallback if available
      if (this.fallbackAdapter) {
        logger.info('[Orchestrator] Trying fallback for download', { fileIdentifier });
        return await this.fallbackAdapter.downloadFile(fileIdentifier, apiKey);
      }
      throw error;
    }
  }

  /**
   * List files in session
   */
  async listFiles(sessionId, apiKey) {
    try {
      return await this.primaryAdapter.listFiles(sessionId, apiKey);
    } catch (error) {
      logger.error('[Orchestrator] List files failed', {
        error: error.message,
        sessionId,
      });
      return [];
    }
  }

  /**
   * Health check for current backend
   */
  async healthCheck() {
    const primaryHealth = await this.primaryAdapter.healthCheck();

    if (this.fallbackAdapter) {
      const fallbackHealth = await this.fallbackAdapter.healthCheck();
      return {
        primary: primaryHealth,
        fallback: fallbackHealth,
      };
    }

    return primaryHealth;
  }

  /**
   * Get current backend type
   */
  getBackendType() {
    return this.backendType;
  }

  /**
   * Get primary adapter
   */
  getAdapter() {
    return this.primaryAdapter;
  }

  /**
   * Helper: Sleep for specified milliseconds
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Singleton instance
let orchestratorInstance = null;

/**
 * Get or create orchestrator instance
 */
function getOrchestrator() {
  if (!orchestratorInstance) {
    orchestratorInstance = new CodeExecutionOrchestrator();
  }
  return orchestratorInstance;
}

/**
 * Reset orchestrator (useful for testing)
 */
function resetOrchestrator() {
  orchestratorInstance = null;
}

module.exports = {
  CodeExecutionOrchestrator,
  getOrchestrator,
  resetOrchestrator,
};

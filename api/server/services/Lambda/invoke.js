const { InvokeCommand } = require('@aws-sdk/client-lambda');
const { logger } = require('@librechat/data-schemas');
const { initializeLambda } = require('./client');
const { getLambdaConfig } = require('./config');

let lambdaClient = null;

/**
 * Get or create Lambda client instance
 */
function getLambdaClient() {
  if (!lambdaClient) {
    lambdaClient = initializeLambda();
  }
  return lambdaClient;
}

/**
 * Invoke Lambda function for code execution
 *
 * @param {Object} params
 * @param {string} params.code - Code to execute
 * @param {string} params.language - Programming language (python, r)
 * @param {string} params.sessionId - Session identifier
 * @param {Array} params.files - Input files [{id, name}]
 * @param {number} params.timeout - Execution timeout in ms
 * @param {Object} params.env - Environment variables
 * @param {string} params.userId - User identifier for logging
 * @returns {Promise<Object>} Execution result
 */
async function invokeLambda({
  code,
  language = 'python',
  sessionId,
  files = [],
  timeout,
  env = {},
  userId,
}) {
  const config = getLambdaConfig();
  const client = getLambdaClient();

  const payload = {
    code,
    language,
    session_id: sessionId,
    files,
    timeout: timeout ? Math.floor(timeout / 1000) : 290, // Convert to seconds
    env,
  };

  logger.info('[Lambda] Invoking function', {
    functionName: config.functionName,
    language,
    sessionId,
    userId,
    codeLength: code.length,
    fileCount: files.length,
  });

  try {
    const command = new InvokeCommand({
      FunctionName: config.functionName,
      InvocationType: 'RequestResponse', // Synchronous
      Payload: JSON.stringify(payload),
    });

    const startTime = Date.now();
    const response = await client.send(command);
    const duration = Date.now() - startTime;

    // Check for Lambda-level errors
    if (response.FunctionError) {
      const errorPayload = JSON.parse(new TextDecoder().decode(response.Payload));
      logger.error('[Lambda] Function error', {
        error: errorPayload,
        userId,
        sessionId,
      });
      throw new Error(`Lambda execution failed: ${errorPayload.errorMessage || 'Unknown error'}`);
    }

    // Parse result
    const result = JSON.parse(new TextDecoder().decode(response.Payload));

    logger.info('[Lambda] Execution completed', {
      success: result.success,
      duration,
      exitCode: result.exitCode,
      outputFiles: result.files?.length || 0,
      userId,
      sessionId,
    });

    return result;

  } catch (error) {
    logger.error('[Lambda] Invocation failed', {
      error: error.message,
      stack: error.stack,
      userId,
      sessionId,
    });

    // Classify error for better handling
    if (error.name === 'TooManyRequestsException') {
      throw new Error('CODE_EXEC_THROTTLED: Too many concurrent executions. Please try again.');
    } else if (error.name === 'ServiceException') {
      throw new Error('CODE_EXEC_UNAVAILABLE: Code execution service temporarily unavailable.');
    } else if (error.message?.includes('timeout')) {
      throw new Error('CODE_EXEC_TIMEOUT: Lambda invocation timeout.');
    }

    throw error;
  }
}

/**
 * Check Lambda function health
 *
 * @returns {Promise<Object>} Health status
 */
async function checkLambdaHealth() {
  try {
    const result = await invokeLambda({
      code: 'print("health check")',
      language: 'python',
      sessionId: 'health-check',
      files: [],
      timeout: 10000,
      userId: 'system',
    });

    return {
      healthy: result.success === true,
      message: result.success ? 'Lambda function is healthy' : 'Lambda function returned error',
      details: result,
    };
  } catch (error) {
    return {
      healthy: false,
      message: `Lambda health check failed: ${error.message}`,
      error: error.message,
    };
  }
}

module.exports = {
  invokeLambda,
  checkLambdaHealth,
  getLambdaClient,
};

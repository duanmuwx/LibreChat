const { LambdaClient } = require('@aws-sdk/client-lambda');
const { logger } = require('@librechat/data-schemas');

/**
 * Initialize AWS Lambda client
 * Similar to initializeS3() pattern in LibreChat
 *
 * @returns {LambdaClient} Configured Lambda client
 */
function initializeLambda() {
  const region = process.env.AWS_LAMBDA_CODE_REGION || process.env.AWS_REGION || 'us-east-1';

  const config = {
    region,
  };

  // Use explicit credentials if provided
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    config.credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    };
  }

  logger.info(`[Lambda] Initializing Lambda client in region: ${region}`);

  return new LambdaClient(config);
}

module.exports = {
  initializeLambda,
};

/**
 * Lambda configuration for code execution
 */

const getLambdaConfig = () => {
  return {
    functionName: process.env.AWS_LAMBDA_FUNCTION_NAME || 'librechat-code-executor',
    region: process.env.AWS_LAMBDA_CODE_REGION || process.env.AWS_REGION || 'us-east-1',
    timeout: parseInt(process.env.CODE_EXEC_TIMEOUT || '300000', 10), // milliseconds
    maxConcurrent: parseInt(process.env.AWS_LAMBDA_MAX_CONCURRENT || '10', 10),
    s3Bucket: process.env.AWS_CODE_EXEC_BUCKET || 'librechat-code-execution',
  };
};

module.exports = {
  getLambdaConfig,
};

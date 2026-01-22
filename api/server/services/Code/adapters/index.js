const LambdaAdapter = require('./lambda');
const ExternalAdapter = require('./external');

/**
 * Factory for creating code execution adapters
 */
class AdapterFactory {
  /**
   * Create adapter based on backend type
   *
   * @param {string} backendType - 'lambda', 'external', or 'both'
   * @returns {CodeExecutionAdapter} Adapter instance
   */
  static createAdapter(backendType = 'lambda') {
    switch (backendType) {
      case 'lambda':
        return new LambdaAdapter();
      case 'external':
        return new ExternalAdapter();
      case 'both':
        // Return Lambda with External as fallback
        // This is handled in orchestrator
        return new LambdaAdapter();
      default:
        throw new Error(`Unknown backend type: ${backendType}`);
    }
  }

  /**
   * Get available adapter types
   */
  static getAvailableTypes() {
    return ['lambda', 'external', 'both'];
  }
}

module.exports = {
  AdapterFactory,
  LambdaAdapter,
  ExternalAdapter,
};

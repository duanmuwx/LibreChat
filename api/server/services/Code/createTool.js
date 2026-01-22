const { tool } = require('@langchain/core/tools');
const { z } = require('zod');
const { getOrchestrator } = require('./orchestrator');
const { mapErrorToUserMessage } = require('./errors');
const { logger } = require('@librechat/data-schemas');

/**
 * Create code execution tool for agents
 * This replaces the direct use of createCodeExecutionTool from @librechat/agents
 *
 * @param {Object} params
 * @param {string} params.userId - User ID
 * @param {Array} params.files - Primed files for execution
 * @param {string} params.apiKey - API key (for fallback)
 * @returns {Tool} LangChain tool instance
 */
function createCodeExecutionTool({ userId, files = [], apiKey }) {
  const orchestrator = getOrchestrator();

  return tool(
    async ({ code, language = 'python' }) => {
      try {
        logger.info('[CodeExecutionTool] Executing code', {
          userId,
          language,
          codeLength: code.length,
          fileCount: files.length,
        });

        // Determine session ID from files or generate new one
        const sessionId = files.length > 0 ? files[0].session_id : `session_${Date.now()}`;

        // Execute code via orchestrator
        const result = await orchestrator.executeCode({
          code,
          language,
          files: files.map(f => ({ id: f.id, name: f.name })),
          sessionId,
          timeout: 300000, // 5 minutes
          env: {},
          userId,
        });

        // Format output for agent
        let output = '';

        if (result.stdout) {
          output += result.stdout;
        }

        if (result.stderr && result.exitCode !== 0) {
          output += `\n\nError:\n${result.stderr}`;
        }

        if (result.files && result.files.length > 0) {
          output += '\n\nGenerated files:';
          result.files.forEach(file => {
            output += `\n- ${file.name} (${formatBytes(file.size)})`;
          });
        }

        // Return result with artifact for file processing
        return JSON.stringify({
          content: output || 'Code executed successfully with no output.',
          artifact: {
            session_id: result.sessionId,
            files: result.files || [],
          },
        });

      } catch (error) {
        logger.error('[CodeExecutionTool] Execution failed', {
          error: error.message,
          userId,
        });

        const userMessage = mapErrorToUserMessage(error);
        return `Error: ${userMessage}`;
      }
    },
    {
      name: 'execute_code',
      description: `Execute Python or R code in a secure sandbox environment.

The code runs in an isolated environment with pre-installed packages:
- Python: numpy, pandas, matplotlib, seaborn, scipy, scikit-learn, Pillow
- R: ggplot2, dplyr, tidyr, readr, data.table

Files uploaded by the user are available in /mnt/data/ directory.
Generated files (plots, CSVs, etc.) will be automatically saved and displayed to the user.

Use this tool when you need to:
- Perform data analysis or calculations
- Create visualizations (matplotlib, ggplot2)
- Process files (CSV, Excel, images)
- Run statistical analysis
- Generate reports

Important notes:
- Maximum execution time: 5 minutes
- No network access (cannot make HTTP requests)
- Working directory: /mnt/data/
- Output files are automatically captured`,
      schema: z.object({
        code: z.string().describe('The Python or R code to execute'),
        language: z.enum(['python', 'r']).default('python').describe('Programming language (python or r)'),
      }),
    }
  );
}

/**
 * Helper: Format bytes to human-readable string
 */
function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}

module.exports = {
  createCodeExecutionTool,
};

const { logger } = require('@librechat/data-schemas');
const { getOrchestrator } = require('./orchestrator');
const { primeFiles: primeSearchFiles } = require('~/app/clients/tools/util/fileSearch');

/**
 * Prepare files for code execution
 * Uploads files to execution backend and returns file manifest
 *
 * @param {Object} options
 * @param {ServerRequest} options.req - Express request
 * @param {string} options.agentId - Agent ID for file access control
 * @param {Object} options.tool_resources - Tool resources with file IDs
 * @param {string} apiKey - API key for authentication
 * @returns {Promise<Object>} Files and tool context
 */
async function primeFiles(options, apiKey) {
  const { tool_resources, req, agentId } = options;
  const orchestrator = getOrchestrator();

  try {
    // Get files from tool resources (reuse existing logic)
    const { files: dbFiles } = await primeSearchFiles({
      ...options,
      tool_resources,
    });

    const files = [];
    const sessions = new Map();
    let toolContext = '';

    for (const file of dbFiles) {
      if (!file) {
        continue;
      }

      // Check if file already has fileIdentifier (already uploaded)
      if (file.metadata?.fileIdentifier) {
        const [sessionId, fileId] = file.metadata.fileIdentifier.split('?')[0].split('/');

        // Check if session is still active
        const isActive = await checkSessionActive(sessionId, fileId, orchestrator, apiKey);

        if (isActive) {
          // File still available, use existing identifier
          if (!toolContext) {
            toolContext = '- Note: The following files are available in the "execute_code" tool environment:';
          }
          toolContext += `\n\t- /mnt/data/${file.filename}`;
          files.push({
            id: fileId,
            session_id: sessionId,
            name: file.filename,
          });
          sessions.set(sessionId, true);
          continue;
        }
      }

      // File needs to be uploaded
      try {
        const { getDownloadStream } = require('~/server/services/Files/strategies').getStrategyFunctions(file.source);
        const stream = await getDownloadStream(req, file.filepath);

        const sessionId = agentId || 'default';
        const fileIdentifier = await orchestrator.uploadFile({
          stream,
          filename: file.filename,
          userId: req.user.id,
          sessionId,
          apiKey,
        });

        // Update file metadata with new identifier
        const { updateFile } = require('~/models');
        await updateFile({
          file_id: file.file_id,
          metadata: {
            ...file.metadata,
            fileIdentifier,
          },
        });

        const [newSessionId, fileId] = fileIdentifier.split('?')[0].split('/');

        if (!toolContext) {
          toolContext = '- Note: The following files are available in the "execute_code" tool environment:';
        }
        toolContext += `\n\t- /mnt/data/${file.filename} (just attached by user)`;

        files.push({
          id: fileId,
          session_id: newSessionId,
          name: file.filename,
        });
        sessions.set(newSessionId, true);

      } catch (error) {
        logger.error('[primeFiles] Error uploading file', {
          fileId: file.file_id,
          filename: file.filename,
          error: error.message,
        });
        // Continue with other files
      }
    }

    return { files, toolContext };

  } catch (error) {
    logger.error('[primeFiles] Error priming files', {
      error: error.message,
      agentId,
    });
    return { files: [], toolContext: '' };
  }
}

/**
 * Check if a session/file is still active
 */
async function checkSessionActive(sessionId, fileId, orchestrator, apiKey) {
  try {
    const adapter = orchestrator.getAdapter();

    // For Lambda adapter, check S3 metadata
    if (adapter.getType() === 'lambda') {
      const metadata = await adapter.getFileMetadata(`${sessionId}/${fileId}`);
      if (!metadata) {
        return false;
      }

      // Check if file is less than 24 hours old
      const uploadTime = new Date(metadata.lastModified);
      const now = new Date();
      const hoursPassed = (now - uploadTime) / (1000 * 60 * 60);
      return hoursPassed < 24;
    }

    // For external adapter, use existing logic
    const files = await orchestrator.listFiles(sessionId, apiKey);
    return files.some(f => f.name.includes(fileId));

  } catch (error) {
    logger.warn('[checkSessionActive] Error checking session', {
      sessionId,
      fileId,
      error: error.message,
    });
    return false;
  }
}

module.exports = {
  primeFiles,
  checkSessionActive,
};

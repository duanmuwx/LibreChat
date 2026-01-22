"""
AWS Lambda handler for code execution
Supports Python code execution in a sandboxed environment
"""

import json
import os
import subprocess
import tempfile
import base64
import traceback
from pathlib import Path
from typing import Dict, List, Any, Optional
import boto3
from botocore.exceptions import ClientError

# Initialize AWS clients
s3_client = boto3.client('s3')
S3_BUCKET = os.environ.get('S3_BUCKET', 'librechat-code-execution')

# Security limits
MAX_EXECUTION_TIME = 290  # seconds (Lambda has 300s max, leave 10s buffer)
MAX_OUTPUT_SIZE = 10 * 1024 * 1024  # 10MB
MAX_FILE_SIZE = 50 * 1024 * 1024  # 50MB


class ExecutionError(Exception):
    """Custom exception for code execution errors"""
    def __init__(self, message: str, error_type: str = 'EXECUTION_ERROR'):
        self.message = message
        self.error_type = error_type
        super().__init__(self.message)


def handler(event: Dict[str, Any], context: Any) -> Dict[str, Any]:
    """
    Main Lambda handler for code execution

    Args:
        event: Lambda event containing:
            - code: The code to execute
            - language: 'python' (only Python is supported)
            - session_id: Session identifier for file persistence
            - files: List of input files [{id, name}]
            - timeout: Optional execution timeout (default: 290s)
        context: Lambda context

    Returns:
        Dict containing:
            - success: Boolean
            - stdout: Standard output
            - stderr: Standard error
            - exitCode: Process exit code
            - duration: Execution time in ms
            - files: List of generated files
            - session_id: Session identifier
            - error: Error details if failed
    """
    try:
        # Extract parameters
        code = event.get('code', '')
        language = event.get('language', 'python').lower()
        session_id = event.get('session_id', 'default')
        input_files = event.get('files', [])
        timeout = min(event.get('timeout', MAX_EXECUTION_TIME), MAX_EXECUTION_TIME)

        # Validate inputs
        MAX_CODE_SIZE = 1 * 1024 * 1024  # 1MB
        if not code or len(code) > MAX_CODE_SIZE:
            raise ExecutionError(f'Code must be between 1 and {MAX_CODE_SIZE} bytes', 'INVALID_INPUT')

        if language not in ['python']:
            raise ExecutionError(f'Unsupported language: {language}. Only Python is supported.', 'UNSUPPORTED_LANGUAGE')

        # Validate session ID format (alphanumeric, underscore, hyphen only)
        import re
        if not re.match(r'^[a-zA-Z0-9_-]{1,64}$', session_id):
            raise ExecutionError('Invalid session_id format', 'INVALID_INPUT')

        # Validate file count
        MAX_INPUT_FILES = 50
        if len(input_files) > MAX_INPUT_FILES:
            raise ExecutionError(f'Too many input files (max {MAX_INPUT_FILES})', 'INVALID_INPUT')

        # Create working directory
        work_dir = Path(tempfile.mkdtemp(prefix=f'exec_{session_id}_'))

        try:
            # Download input files from S3
            download_input_files(session_id, input_files, work_dir)

            # Execute Python code
            result = execute_python(code, work_dir, timeout)

            # Collect output files
            output_files = collect_output_files(session_id, input_files, work_dir)

            # Upload output files to S3
            uploaded_files = upload_output_files(session_id, output_files)

            return {
                'success': True,
                'stdout': result['stdout'][:MAX_OUTPUT_SIZE],
                'stderr': result['stderr'][:MAX_OUTPUT_SIZE] if result['stderr'] else '',
                'exitCode': result['exitCode'],
                'duration': result['duration'],
                'files': uploaded_files,
                'session_id': session_id,
            }

        finally:
            # Cleanup working directory
            cleanup_directory(work_dir)

    except ExecutionError as e:
        return {
            'success': False,
            'error': {
                'message': e.message,
                'type': e.error_type,
            },
            'session_id': event.get('session_id', 'unknown'),
        }

    except Exception as e:
        return {
            'success': False,
            'error': {
                'message': str(e),
                'type': 'INTERNAL_ERROR',
                'stack': traceback.format_exc(),
            },
            'session_id': event.get('session_id', 'unknown'),
        }


def download_input_files(session_id: str, files: List[Dict], work_dir: Path) -> None:
    """Download input files from S3 to working directory"""
    for file_info in files:
        file_id = file_info.get('id')
        file_name = file_info.get('name')

        if not file_id or not file_name:
            continue

        try:
            s3_key = f'sessions/{session_id}/inputs/{file_id}'
            local_path = work_dir / file_name

            s3_client.download_file(S3_BUCKET, s3_key, str(local_path))
        except ClientError as e:
            if e.response['Error']['Code'] == 'NoSuchKey':
                raise ExecutionError(f'Input file not found: {file_name}', 'FILE_NOT_FOUND')
            raise


def execute_python(code: str, work_dir: Path, timeout: int) -> Dict[str, Any]:
    """
    Execute Python code in sandboxed environment

    Args:
        code: Python code to execute
        work_dir: Working directory for execution
        timeout: Execution timeout in seconds

    Returns:
        Dict with stdout, stderr, exitCode, duration
    """
    import time

    # Write code to file
    script_file = work_dir / 'script.py'
    script_file.write_text(code, encoding='utf-8')

    # Prepare environment
    exec_env = os.environ.copy()
    exec_env['PYTHONUNBUFFERED'] = '1'
    exec_env['MPLBACKEND'] = 'Agg'  # Non-interactive matplotlib backend

    start_time = time.time()

    try:
        result = subprocess.run(
            ['python3', str(script_file)],
            cwd=str(work_dir),
            capture_output=True,
            timeout=timeout,
            text=True,
            env=exec_env,
        )

        duration = int((time.time() - start_time) * 1000)  # milliseconds

        return {
            'stdout': result.stdout,
            'stderr': result.stderr,
            'exitCode': result.returncode,
            'duration': duration,
        }

    except subprocess.TimeoutExpired:
        duration = int((time.time() - start_time) * 1000)
        raise ExecutionError(
            f'Code execution timeout after {timeout} seconds',
            'TIMEOUT'
        )

    except Exception as e:
        raise ExecutionError(f'Python execution failed: {str(e)}', 'EXECUTION_FAILED')


def collect_output_files(session_id: str, input_files: List[Dict], work_dir: Path) -> List[Dict]:
    """
    Collect files generated during execution

    Args:
        session_id: Session identifier
        input_files: List of input files to exclude
        work_dir: Working directory to scan

    Returns:
        List of output file info dicts
    """
    input_names = {f.get('name') for f in input_files}
    output_files = []

    for file_path in work_dir.iterdir():
        if not file_path.is_file():
            continue

        # Skip input files and script files
        if file_path.name in input_names or file_path.name == 'script.py':
            continue

        # Check file size
        file_size = file_path.stat().st_size
        if file_size > MAX_FILE_SIZE:
            continue

        # Read file content
        try:
            with open(file_path, 'rb') as f:
                content = f.read()

            output_files.append({
                'name': file_path.name,
                'content': content,
                'size': file_size,
            })
        except Exception as e:
            print(f'Error reading output file {file_path.name}: {e}')
            continue

    return output_files


def upload_output_files(session_id: str, output_files: List[Dict]) -> List[Dict]:
    """
    Upload output files to S3

    Args:
        session_id: Session identifier
        output_files: List of files with content

    Returns:
        List of uploaded file metadata
    """
    import secrets
    import string

    uploaded = []

    for file_info in output_files:
        try:
            # Generate unique file ID
            alphabet = string.ascii_letters + string.digits + '_-'
            file_id = ''.join(secrets.choice(alphabet) for _ in range(21))

            # Upload to S3
            s3_key = f'sessions/{session_id}/outputs/{file_id}'

            s3_client.put_object(
                Bucket=S3_BUCKET,
                Key=s3_key,
                Body=file_info['content'],
                Metadata={
                    'original_filename': file_info['name'],
                    'session_id': session_id,
                }
            )

            uploaded.append({
                'id': file_id,
                'name': file_info['name'],
                'size': file_info['size'],
            })

        except Exception as e:
            print(f'Error uploading file {file_info["name"]}: {e}')
            continue

    return uploaded


def cleanup_directory(work_dir: Path) -> None:
    """Recursively delete working directory"""
    import shutil

    try:
        if work_dir.exists():
            shutil.rmtree(work_dir)
    except Exception as e:
        print(f'Error cleaning up directory {work_dir}: {e}')

# Dockerfile for AWS Lambda code execution
# Python 3.12 only (R support removed to simplify deployment)

FROM public.ecr.aws/lambda/python:3.12

# Install system dependencies for Python scientific packages
RUN dnf update -y && \
    dnf install -y \
    gcc \
    gcc-c++ \
    make \
    && dnf clean all

# Copy Python requirements and install
COPY requirements.txt ${LAMBDA_TASK_ROOT}/
RUN pip install --no-cache-dir -r ${LAMBDA_TASK_ROOT}/requirements.txt

# Copy Lambda handler
COPY handler.py ${LAMBDA_TASK_ROOT}/

# Set environment variables for security
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV MPLBACKEND=Agg

# Lambda will invoke handler.handler
CMD ["handler.handler"]

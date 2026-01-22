#!/bin/bash

#############################################################
# Build and Push Lambda Docker Image to ECR
# Note: Lambda supports Python 3.12 only (R support removed)
#############################################################

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Default values
ENVIRONMENT=${1:-production}
AWS_REGION=${AWS_CODE_EXEC_REGION:-us-east-1}
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text 2>/dev/null || echo "")

# Validate AWS credentials
if [ -z "$AWS_ACCOUNT_ID" ]; then
    echo -e "${RED}Error: AWS credentials not configured${NC}"
    echo "Please configure AWS CLI with 'aws configure' or set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY"
    exit 1
fi

echo -e "${GREEN}Building Lambda Docker Image${NC}"
echo "Environment: $ENVIRONMENT"
echo "AWS Region: $AWS_REGION"
echo "AWS Account ID: $AWS_ACCOUNT_ID"
echo ""

# ECR repository name and URI
ECR_REPO_NAME="librechat-code-executor-${ENVIRONMENT}"
ECR_URI="${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com/${ECR_REPO_NAME}"

# Navigate to Lambda directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
LAMBDA_DIR="${SCRIPT_DIR}/../../lambda/code-executor"

if [ ! -d "$LAMBDA_DIR" ]; then
    echo -e "${RED}Error: Lambda directory not found at $LAMBDA_DIR${NC}"
    exit 1
fi

cd "$LAMBDA_DIR"

# Detect if we need sudo for docker
DOCKER_CMD="docker"
if ! docker ps >/dev/null 2>&1; then
    if sudo docker ps >/dev/null 2>&1; then
        DOCKER_CMD="sudo docker"
        echo -e "${YELLOW}Note: Using sudo for Docker commands${NC}"
    else
        echo -e "${RED}Error: Cannot access Docker daemon${NC}"
        echo "Please run: sudo usermod -aG docker \$USER && newgrp docker"
        exit 1
    fi
fi

echo -e "${YELLOW}Step 1: Logging into ECR${NC}"
aws ecr get-login-password --region "$AWS_REGION" | \
    $DOCKER_CMD login --username AWS --password-stdin "$AWS_ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"

if [ $? -ne 0 ]; then
    echo -e "${RED}Error: Failed to login to ECR${NC}"
    exit 1
fi

echo -e "${YELLOW}Step 2: Building Docker image${NC}"
$DOCKER_CMD build --platform linux/amd64 -t "${ECR_REPO_NAME}:latest" .

if [ $? -ne 0 ]; then
    echo -e "${RED}Error: Docker build failed${NC}"
    exit 1
fi

echo -e "${YELLOW}Step 3: Tagging image${NC}"
IMAGE_TAG=$(date +%Y%m%d-%H%M%S)
$DOCKER_CMD tag "${ECR_REPO_NAME}:latest" "${ECR_URI}:latest"
$DOCKER_CMD tag "${ECR_REPO_NAME}:latest" "${ECR_URI}:${IMAGE_TAG}"

echo -e "${YELLOW}Step 4: Pushing image to ECR${NC}"
$DOCKER_CMD push "${ECR_URI}:latest"
$DOCKER_CMD push "${ECR_URI}:${IMAGE_TAG}"

if [ $? -ne 0 ]; then
    echo -e "${RED}Error: Failed to push image to ECR${NC}"
    exit 1
fi

echo ""
echo -e "${GREEN}✓ Successfully built and pushed Lambda image${NC}"
echo -e "Repository: ${ECR_URI}"
echo ""
echo -e "${YELLOW}Next steps:${NC}"
echo "1. If you haven't deployed the stack yet, run: ./infrastructure/scripts/deploy.sh $ENVIRONMENT"
echo "2. If the stack is already deployed, update the Lambda function:"
echo "   aws lambda update-function-code \\"
echo "     --function-name librechat-code-executor-${ENVIRONMENT} \\"
echo "     --image-uri ${ECR_URI}:latest \\"
echo "     --region ${AWS_REGION}"

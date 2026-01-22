#!/bin/bash

#############################################################
# Deploy Code Execution Infrastructure to AWS
#############################################################

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Default values
ENVIRONMENT=${1:-production}
AWS_REGION=${AWS_CODE_EXEC_REGION:-us-east-1}
STACK_NAME="librechat-code-executor-${ENVIRONMENT}"

echo -e "${GREEN}Deploying LibreChat Code Execution Infrastructure${NC}"
echo "Environment: $ENVIRONMENT"
echo "AWS Region: $AWS_REGION"
echo "Stack Name: $STACK_NAME"
echo ""

# Validate AWS credentials
AWS_ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text 2>/dev/null || echo "")
if [ -z "$AWS_ACCOUNT_ID" ]; then
    echo -e "${RED}Error: AWS credentials not configured${NC}"
    echo "Please configure AWS CLI with 'aws configure' or set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY"
    exit 1
fi

# Script directory
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
CF_TEMPLATE="${SCRIPT_DIR}/../cloudformation/code-executor.yaml"

if [ ! -f "$CF_TEMPLATE" ]; then
    echo -e "${RED}Error: CloudFormation template not found at $CF_TEMPLATE${NC}"
    exit 1
fi

# Check if stack exists
STACK_EXISTS=$(aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --region "$AWS_REGION" \
    2>/dev/null || echo "")

if [ -z "$STACK_EXISTS" ]; then
    echo -e "${YELLOW}First deployment - will create infrastructure in phases${NC}"

    # Phase 1: Create ECR repository manually (not via CloudFormation to avoid conflicts)
    echo -e "${YELLOW}Step 1: Creating ECR repository${NC}"

    ECR_REPO_NAME="librechat-code-executor-${ENVIRONMENT}"

    # Check if ECR repository exists
    ECR_EXISTS=$(aws ecr describe-repositories \
        --repository-names "$ECR_REPO_NAME" \
        --region "$AWS_REGION" \
        2>/dev/null || echo "")

    if [ -z "$ECR_EXISTS" ]; then
        aws ecr create-repository \
            --repository-name "$ECR_REPO_NAME" \
            --image-scanning-configuration scanOnPush=true \
            --region "$AWS_REGION" \
            --tags \
                Key=Application,Value=LibreChat \
                Key=Component,Value=CodeExecution \
                Key=Environment,Value="$ENVIRONMENT" \
            >/dev/null

        # Add lifecycle policy
        aws ecr put-lifecycle-policy \
            --repository-name "$ECR_REPO_NAME" \
            --lifecycle-policy-text '{"rules":[{"rulePriority":1,"description":"Keep last 5 images","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":5},"action":{"type":"expire"}}]}' \
            --region "$AWS_REGION" \
            >/dev/null

        echo -e "${GREEN}✓ ECR repository created${NC}"
    else
        echo -e "${BLUE}ECR repository already exists${NC}"
    fi

    # Phase 2: Build and push Docker image BEFORE creating Lambda
    echo ""
    echo -e "${YELLOW}Step 2: Building and pushing Lambda Docker image${NC}"
    "${SCRIPT_DIR}/build-lambda.sh" "$ENVIRONMENT"

    # Phase 3: Now deploy the full CloudFormation stack with Lambda
    echo ""
    echo -e "${YELLOW}Step 3: Deploying CloudFormation stack${NC}"

    ACTION="create-stack"
    WAIT_CMD="stack-create-complete"
else
    echo -e "${YELLOW}Updating existing CloudFormation stack...${NC}"
    ACTION="update-stack"
    WAIT_CMD="stack-update-complete"
fi

# Deploy CloudFormation stack
aws cloudformation "$ACTION" \
    --stack-name "$STACK_NAME" \
    --template-body "file://$CF_TEMPLATE" \
    --parameters \
        ParameterKey=EnvironmentName,ParameterValue="$ENVIRONMENT" \
        ParameterKey=LambdaMemorySize,ParameterValue="${LAMBDA_MEMORY_SIZE:-2048}" \
        ParameterKey=LambdaTimeout,ParameterValue="${LAMBDA_TIMEOUT:-300}" \
    --capabilities CAPABILITY_NAMED_IAM \
    --region "$AWS_REGION" \
    --tags \
        Key=Project,Value=LibreChat \
        Key=Component,Value=CodeExecution \
        Key=Environment,Value="$ENVIRONMENT" \
        Key=ManagedBy,Value=CloudFormation

if [ $? -ne 0 ] && [ "$ACTION" = "update-stack" ]; then
    # Check if error was "No updates to be performed"
    if aws cloudformation describe-stacks --stack-name "$STACK_NAME" --region "$AWS_REGION" >/dev/null 2>&1; then
        echo -e "${BLUE}No updates to be performed${NC}"
    else
        echo -e "${RED}Error: Stack deployment failed${NC}"
        exit 1
    fi
else
    echo -e "${YELLOW}Waiting for stack to be ready (this may take 3-5 minutes)...${NC}"
    aws cloudformation wait "$WAIT_CMD" \
        --stack-name "$STACK_NAME" \
        --region "$AWS_REGION"
fi

# Get stack outputs
echo ""
echo -e "${YELLOW}Step 4: Retrieving stack outputs${NC}"

OUTPUTS=$(aws cloudformation describe-stacks \
    --stack-name "$STACK_NAME" \
    --region "$AWS_REGION" \
    --query 'Stacks[0].Outputs' \
    --output json)

# Extract values
BUCKET_NAME=$(echo "$OUTPUTS" | jq -r '.[] | select(.OutputKey=="BucketName") | .OutputValue')
FUNCTION_NAME=$(echo "$OUTPUTS" | jq -r '.[] | select(.OutputKey=="FunctionName") | .OutputValue')
FUNCTION_ARN=$(echo "$OUTPUTS" | jq -r '.[] | select(.OutputKey=="FunctionArn") | .OutputValue')
ECR_REPO_URI=$(echo "$OUTPUTS" | jq -r '.[] | select(.OutputKey=="ECRRepositoryUri") | .OutputValue')

echo -e "${GREEN}✓ Stack deployed successfully${NC}"
echo ""
echo -e "${BLUE}Stack Outputs:${NC}"
echo "  Bucket Name: $BUCKET_NAME"
echo "  Function Name: $FUNCTION_NAME"
echo "  Function ARN: $FUNCTION_ARN"
echo "  ECR Repository: $ECR_REPO_URI"

# For updates, rebuild and push the image
if [ "$ACTION" = "update-stack" ]; then
    echo ""
    echo -e "${YELLOW}Step 5: Rebuilding and pushing Lambda Docker image${NC}"
    "${SCRIPT_DIR}/build-lambda.sh" "$ENVIRONMENT"

    # Update Lambda function with new image
    echo ""
    echo -e "${YELLOW}Step 6: Updating Lambda function with new image${NC}"
    aws lambda update-function-code \
        --function-name "$FUNCTION_NAME" \
        --image-uri "${ECR_REPO_URI}:latest" \
        --region "$AWS_REGION" \
        >/dev/null
fi

echo -e "${GREEN}✓ Lambda function updated${NC}"

# Wait for function to be ready
echo -e "${YELLOW}Waiting for Lambda function to be ready...${NC}"
aws lambda wait function-updated \
    --function-name "$FUNCTION_NAME" \
    --region "$AWS_REGION"

# Final output
echo ""
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "${GREEN}✓ Deployment Complete!${NC}"
echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo -e "${BLUE}Add the following to your .env file:${NC}"
echo ""
echo "CODE_EXECUTION_BACKEND=lambda"
echo "AWS_LAMBDA_FUNCTION_NAME=$FUNCTION_NAME"
echo "AWS_CODE_EXEC_BUCKET=$BUCKET_NAME"
echo "AWS_CODE_EXEC_REGION=$AWS_REGION"
echo ""
echo -e "${YELLOW}Optional: If not using IAM roles/instance profiles${NC}"
echo "# AWS_ACCESS_KEY_ID=your_access_key"
echo "# AWS_SECRET_ACCESS_KEY=your_secret_key"
echo ""
echo -e "${BLUE}Health check:${NC}"
echo "  curl -X POST http://localhost:3080/api/code-execution/health"
echo ""

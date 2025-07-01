#!/bin/bash
# Bash 脚本：注入 git commit hash 到 .env
# 用法：在 CI/CD 或本地执行

ENV_FILE="../.env"
COMMIT_HASH=$(git rev-parse HEAD)
sed -i "s/REACT_APP_GIT_COMMIT_HASH=.*/REACT_APP_GIT_COMMIT_HASH=$COMMIT_HASH/" "$ENV_FILE"
echo "已注入 commit hash: $COMMIT_HASH 到 $ENV_FILE"

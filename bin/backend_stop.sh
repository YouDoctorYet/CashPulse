#!/usr/bin/env bash
set -e

BACKEND_PORT="${1:-3001}"

echo "Sending shutdown request to hosted backend on port $BACKEND_PORT..."

curl -k -s -X POST "https://localhost:$BACKEND_PORT/shutdown" \
    -H "Content-Type: application/json" \
    -d '{}' || echo "Note: Backend may not be running or is using HTTP"

echo "Shutdown request sent."

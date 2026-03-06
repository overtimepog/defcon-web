#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

# Kill any existing defcon dev servers
existing_pids=$(lsof -ti :5173 2>/dev/null || true)
if [ -n "$existing_pids" ]; then
  echo "Killing existing dev server(s) on port 5173..."
  echo "$existing_pids" | xargs kill -9 2>/dev/null || true
  sleep 1
fi

echo "Starting DEFCON dev server..."
npx vite --open

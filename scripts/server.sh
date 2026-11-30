#!/bin/sh
set -eu
cd "$(dirname "$0")/../apps/server"
npm run dev

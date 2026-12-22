#!/bin/sh
curl -sSL -o tool.tar.gz https://example.com/tool-1.2.3.tar.gz
tar -xzf tool.tar.gz
bash ./scripts/install-local.sh

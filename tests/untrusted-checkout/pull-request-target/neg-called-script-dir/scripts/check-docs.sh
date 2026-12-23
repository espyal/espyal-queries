#!/bin/bash
set -e
grep -c TODO "$1/README.md"
make docs

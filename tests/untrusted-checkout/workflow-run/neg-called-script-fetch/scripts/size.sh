#!/bin/bash
set -e
git fetch origin "$HEAD_SHA"
git diff --stat HEAD FETCH_HEAD
./gradlew assemble
